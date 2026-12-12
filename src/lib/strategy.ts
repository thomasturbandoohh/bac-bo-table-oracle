// Pure signal logic: multi-strategy consensus + signal state machine. Never sent to the browser.
export type Side = "player" | "banker";
export type Outcome = Side | "tie";

export type Round = {
  id: string;
  settledAt: string;
  outcome: Outcome;
  player: number;
  banker: number;
};

export type OpenSignal = { side: Side; stage: 0 | 1; baseId: string };

export type BotState = {
  openSignal: OpenSignal | null;
  waitRounds: number;
  greens: number;
  reds: number;
  streak: number;
};

export type BotEvent =
  | { type: "gale"; side: Side; round: Round }
  | { type: "green"; kind: "first" | "gale" | "tie"; round: Round; rate: number }
  | { type: "red"; round: Round; rate: number }
  | { type: "score"; greens: number; reds: number; rate: number }
  | { type: "streak"; count: number };

export function hitRate(greens: number, reds: number): number {
  const total = greens + reds;
  return total === 0 ? 0 : (greens / total) * 100;
}

/** Applies new rounds (oldest first) to the state and returns the messages to send. */
export function applyRounds(state: BotState, rounds: Round[]): { state: BotState; events: BotEvent[] } {
  const s: BotState = { ...state };
  const events: BotEvent[] = [];
  for (const round of rounds) {
    const sig = s.openSignal;
    if (sig) {
      const won = round.outcome === "tie" || round.outcome === sig.side;
      if (won) {
        s.greens += 1;
        s.streak += 1;
        s.openSignal = null;
        s.waitRounds = 1;
        const kind = round.outcome === "tie" ? "tie" : sig.stage === 0 ? "first" : "gale";
        const rate = hitRate(s.greens, s.reds);
        events.push({ type: "green", kind, round, rate });
        events.push({ type: "score", greens: s.greens, reds: s.reds, rate });
        if (s.streak >= 3) events.push({ type: "streak", count: s.streak });
      } else if (sig.stage === 0) {
        s.openSignal = { ...sig, stage: 1 };
        events.push({ type: "gale", side: sig.side, round });
      } else {
        s.reds += 1;
        s.streak = 0;
        s.openSignal = null;
        s.waitRounds = 0;
        const rate = hitRate(s.greens, s.reds);
        events.push({ type: "red", round, rate });
        events.push({ type: "score", greens: s.greens, reds: s.reds, rate });
      }
    } else if (s.waitRounds > 0) {
      s.waitRounds -= 1;
    }
  }
  return { state: s, events };
}

const isP = (x: Side | undefined) => (x === "player" ? 1 : 0);
const opposite = (s: Side): Side => (s === "player" ? "banker" : "player");

function sidesOnly(history: Round[]): Side[] {
  return history.map((r) => r.outcome).filter((o): o is Side => o !== "tie");
}

function runLength(seq: Side[]): number {
  if (seq.length === 0) return 0;
  const last = seq[seq.length - 1]!;
  let n = 1;
  for (let i = seq.length - 2; i >= 0 && seq[i] === last; i--) n++;
  return n;
}

function markovProb(seq: Side[], order: 1 | 2): number | null {
  const n = seq.length;
  if (n < order + 5) return null;
  const last = seq[n - 1]!;
  const prev = seq[n - 2];
  let c = 0;
  let t = 0;
  for (let i = order; i < n; i++) {
    if (order === 1) {
      if (seq[i - 1] === last) {
        t++;
        c += isP(seq[i]);
      }
    } else if (prev !== undefined && seq[i - 2] === prev && seq[i - 1] === last) {
      t++;
      c += isP(seq[i]);
    }
  }
  if (t < 4) return null;
  return (c + 1) / (t + 2);
}

function windowRate(seq: Side[], size: number): number | null {
  if (seq.length < size) return null;
  const w = seq.slice(-size);
  return (w.reduce((a, x) => a + isP(x), 0) + 1) / (w.length + 2);
}

function chopScore(seq: Side[], lookback: number): number | null {
  if (seq.length < lookback + 1) return null;
  const w = seq.slice(-lookback);
  let flips = 0;
  for (let i = 1; i < w.length; i++) if (w[i] !== w[i - 1]) flips++;
  return flips / (w.length - 1);
}

function patternRepeat(seq: Side[], patternLen: number): Side | null {
  if (seq.length < patternLen * 3) return null;
  const pat = seq.slice(-patternLen);
  let hits = 0;
  let total = 0;
  for (let i = 0; i + patternLen < seq.length; i++) {
    let match = true;
    for (let j = 0; j < patternLen; j++) {
      if (seq[i + j] !== pat[j]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    const next = seq[i + patternLen];
    if (!next) continue;
    total++;
    if (next === pat[0]) hits++; // weak signal; we track side of what followed
  }
  // Count what actually followed the pattern historically
  let followP = 0;
  let followT = 0;
  for (let i = 0; i + patternLen < seq.length; i++) {
    let match = true;
    for (let j = 0; j < patternLen; j++) {
      if (seq[i + j] !== pat[j]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    const next = seq[i + patternLen];
    if (!next) continue;
    followT++;
    followP += isP(next);
  }
  if (followT < 3) return null;
  const p = (followP + 1) / (followT + 2);
  if (Math.abs(p - 0.5) < 0.12) return null;
  return p > 0.5 ? "player" : "banker";
}

function streakBreakVote(seq: Side[]): Side | null {
  const len = runLength(seq);
  const last = seq[seq.length - 1];
  if (!last || len < 4) return null;
  // After long streak, vote mean-reversion (break)
  if (len >= 5) return opposite(last);
  if (len === 4) return opposite(last);
  return null;
}

function streakContinueVote(seq: Side[]): Side | null {
  const len = runLength(seq);
  const last = seq[seq.length - 1];
  if (!last || len < 2 || len > 3) return null;
  // Short healthy streak: slight continue bias
  return last;
}

function scoreGapVote(history: Round[]): Side | null {
  const recent = history.filter((r) => r.outcome !== "tie").slice(-20);
  if (recent.length < 12) return null;
  let playerEdge = 0;
  for (const r of recent) {
    const gap = r.player - r.banker;
    if (r.outcome === "player") playerEdge += gap;
    else playerEdge -= gap;
  }
  if (Math.abs(playerEdge) < 8) return null;
  return playerEdge > 0 ? "player" : "banker";
}

function alternationVote(seq: Side[]): Side | null {
  const chop = chopScore(seq, 10);
  if (chop === null) return null;
  const last = seq[seq.length - 1];
  if (!last) return null;
  // Strong chop → expect alternate
  if (chop >= 0.7) return opposite(last);
  // Very sticky → expect continue
  if (chop <= 0.25 && runLength(seq) >= 2) return last;
  return null;
}

function mirrorVote(seq: Side[]): Side | null {
  // Padrão espelho: AABB -> A, ABBA -> A
  if (seq.length < 4) return null;
  const [a, b, c, d] = seq.slice(-4) as [Side, Side, Side, Side];
  if (a === b && c === d && a !== c) return a;
  if (a !== b && b === c && a === d) return opposite(d);
  return null;
}

function doubleChopVote(seq: Side[]): Side | null {
  // Padrão 2x2 (AABBAA...): continua o bloco de dois
  if (seq.length < 6) return null;
  const w = seq.slice(-6);
  const pairs = w[0] === w[1] && w[2] === w[3] && w[4] === w[5] && w[1] !== w[2] && w[3] !== w[4];
  if (pairs) return opposite(w[5]!);
  const last = seq.slice(-5);
  if (last[0] === last[1] && last[2] === last[3] && last[1] !== last[2] && last[4] !== last[3]) return last[4]!;
  return null;
}

function tieRecoveryVote(history: Round[]): Side | null {
  // Após empate, a cor anterior ao empate tende a se repetir
  const n = history.length;
  if (n < 2 || history[n - 1]!.outcome !== "tie") return null;
  for (let i = n - 2; i >= 0; i--) {
    const o = history[i]!.outcome;
    if (o !== "tie") return o;
  }
  return null;
}

function majoritySide(votes: Array<Side | null>, minAgree: number): Side | null {
  let p = 0;
  let b = 0;
  for (const v of votes) {
    if (v === "player") p++;
    else if (v === "banker") b++;
  }
  if (p >= minAgree && p > b) return "player";
  if (b >= minAgree && b > p) return "banker";
  return null;
}

/**
 * Multi-strategy live consensus.
 * Only enters when several independent strategies agree on the same side.
 * Fewer signals, higher filter — tuned for selective assertiveness.
 */
export function decideEntry(history: Round[]): Side | null {
  const seq = sidesOnly(history);
  if (seq.length < 20) return null;

  const pM1 = markovProb(seq, 1);
  const pM2 = markovProb(seq, 2);
  const p8 = windowRate(seq, 8);
  const p16 = windowRate(seq, 16);
  const p24 = windowRate(seq, 24);

  const fromProb = (p: number | null, edge = 0.08): Side | null => {
    if (p === null) return null;
    if (p >= 0.5 + edge) return "player";
    if (p <= 0.5 - edge) return "banker";
    return null;
  };

  const votes: Array<Side | null> = [
    fromProb(pM1, 0.1),
    fromProb(pM2, 0.1),
    fromProb(p8, 0.12),
    fromProb(p16, 0.1),
    fromProb(p24, 0.08),
    patternRepeat(seq, 2),
    patternRepeat(seq, 3),
    streakBreakVote(seq),
    streakContinueVote(seq),
    alternationVote(seq),
    scoreGapVote(history),
    patternRepeat(seq, 4),
    mirrorVote(seq),
    doubleChopVote(seq),
    tieRecoveryVote(history),
  ];

  // Require strong consensus: at least 5 strategies pointing the same way,
  // and the winner must outnumber the other side by 3+.
  let p = 0;
  let b = 0;
  for (const v of votes) {
    if (v === "player") p++;
    else if (v === "banker") b++;
  }
  if (p >= 4 && p - b >= 3) return "player";
  if (b >= 4 && b - p >= 3) return "banker";

  // Secondary path: 4+ agree and no disagreement from markov2/window16
  const core = majoritySide([fromProb(pM2, 0.08), fromProb(p16, 0.08), alternationVote(seq), streakBreakVote(seq), patternRepeat(seq, 2)], 3);
  if (core) {
    const agree = votes.filter((v) => v === core).length;
    const against = votes.filter((v) => v && v !== core).length;
    if (agree >= 3 && against <= 1) return core;
  }

  return null;
}

export const emoji = (o: Outcome) => (o === "player" ? "🔵" : o === "banker" ? "🔴" : "🟡");
export const colorName = (s: Side) => (s === "player" ? "AZUL" : "VERMELHO");
export const fmtRate = (r: number) => `${r.toFixed(1)}%`;

export function fmtResult(r: Round): string {
  if (r.outcome === "banker") return `🔴 ${r.banker} x ${r.player} 🔵`;
  if (r.outcome === "player") return `🔵 ${r.player} x ${r.banker} 🔴`;
  return `🟡 ${r.player} x ${r.banker} 🟡`;
}

/** Entrada no estilo dos prints do canal. */
export function entryText(side: Side, _lastOutcome: Outcome): string {
  return `🎯 ENTRADA: ${emoji(side)} ${colorName(side)}\nProteção: 🟡`;
}

export function eventText(e: BotEvent): string {
  switch (e.type) {
    case "gale":
      return `⚠️ G1: ${emoji(e.side)} ${colorName(e.side)}\nProteção: 🟡`;
    case "green":
      if (e.kind === "tie") return `🟡 EMPATE NO BAC BO!`;
      return `✅ GREEN NO BAC BO!`;
    case "red":
      return `❌ RED NO BAC BO!`;
    case "score":
      return `📊 PLACAR ATUAL\nVitória: ${e.greens}\nLoss: ${e.reds}\nAssertividade: ${fmtRate(e.rate)}`;
    case "streak":
      return `🔥 SEQUÊNCIA\n${e.count} greens seguidos!`;
  }
}
