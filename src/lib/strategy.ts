// Pure signal logic: pattern analysis and the signal state machine. Never sent to the browser.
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

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const clamp = (p: number) => Math.min(0.95, Math.max(0.05, p));

/**
 * Decides the next entry from history (oldest first), or null when no edge is found.
 * Combines 2nd and 1st order Markov transitions, run-length survival and base rate.
 */
export function decideEntry(history: Round[]): Side | null {
  const seq = history.map((r) => r.outcome).filter((o): o is Side => o !== "tie");
  if (seq.length < 30) return null;
  const n = seq.length;
  const last = seq[n - 1];
  const prev = seq[n - 2];
  if (!last || !prev) return null;
  const isP = (x: Side | undefined) => (x === "player" ? 1 : 0);

  // Base rate of player.
  const pBase = (seq.reduce((a, x) => a + isP(x), 0) + 1) / (n + 2);

  // Markov order 1 and 2: probability next is player.
  let c1 = 0, t1 = 0, c2 = 0, t2 = 0;
  for (let i = 2; i < n; i++) {
    const a = seq[i - 2], b = seq[i - 1], c = seq[i];
    if (b === last) { t1++; c1 += isP(c); }
    if (a === prev && b === last) { t2++; c2 += isP(c); }
  }
  const pM1 = (c1 + 1) / (t1 + 2);
  const pM2 = (c2 + 1) / (t2 + 2);

  // Run-length survival: chance the current run continues.
  let runLen = 1;
  for (let i = n - 2; i >= 0 && seq[i] === last; i--) runLen++;
  const runs: number[] = [];
  let len = 1;
  for (let i = 1; i < n; i++) {
    if (seq[i] === seq[i - 1]) len++;
    else { runs.push(len); len = 1; }
  }
  const reach = runs.filter((r) => r >= runLen).length;
  const survive = runs.filter((r) => r >= runLen + 1).length;
  const pContinue = (survive + 1) / (reach + 2);
  const pRun = last === "player" ? pContinue : 1 - pContinue;

  // Short-window momentum (last 12).
  const recent = seq.slice(-12);
  const pRecent = (recent.reduce((a, x) => a + isP(x), 0) + 1) / (recent.length + 2);

  const score =
    0.35 * logit(clamp(pM2)) +
    0.2 * logit(clamp(pM1)) +
    0.3 * logit(clamp(pRun)) +
    0.1 * logit(clamp(pRecent)) +
    0.05 * logit(clamp(pBase));
  const p = sigmoid(score);
  if (Math.abs(p - 0.5) < 0.04) return null;
  return p > 0.5 ? "player" : "banker";
}

export const emoji = (o: Outcome) => (o === "player" ? "🔵" : o === "banker" ? "🔴" : "🟡");
export const colorName = (s: Side) => (s === "player" ? "AZUL" : "VERMELHO");
export const fmtRate = (r: number) => `${r.toFixed(1).replace(".", ",")}%`;

export function fmtResult(r: Round): string {
  if (r.outcome === "banker") return `🔴 ${r.banker} x ${r.player} 🔵`;
  if (r.outcome === "player") return `🔵 ${r.player} x ${r.banker} 🔴`;
  return `🟡 ${r.player} x ${r.banker} 🟡`;
}

export function entryText(side: Side, lastOutcome: Outcome): string {
  return `<b>ENTRADA CONFIRMADA 🚨</b>\n\n🎲 Mesa: Bac Bo Live\n${emoji(side)} Entrar no: ${colorName(side)}\n🟡 Proteção: EMPATE\n🔁 Até 1 gale\n🎯 Último resultado: ${emoji(lastOutcome)}`;
}

export function eventText(e: BotEvent): string {
  switch (e.type) {
    case "gale":
      return `<b>GALE 1 ⚠️</b>\n\nSaiu ${emoji(e.round.outcome)}, seguimos para o gale.\n${emoji(e.side)} Dobrar no: ${colorName(e.side)}\n🟡 Manter proteção no EMPATE`;
    case "green": {
      const line =
        e.kind === "first" ? "🎯 Acertamos de primeira" : e.kind === "gale" ? "🔁 Batemos no gale" : "🛡️ A proteção no empate pagou";
      return `<b>GREEN ✅✅✅</b>\n\n${line}\n🎲 Resultado: ${fmtResult(e.round)}\n📈 Assertividade: ${fmtRate(e.rate)}`;
    }
    case "red":
      return `<b>RED ❌❌❌</b>\n\n🎲 Resultado: ${fmtResult(e.round)}\n📉 Assertividade: ${fmtRate(e.rate)}\n🧠 Voltando a analisar a mesa…`;
    case "score":
      return `<b>PLACAR 📊</b>\n\n✅ Green: ${e.greens}\n❌ Red: ${e.reds}\n🎯 Assertividade: ${fmtRate(e.rate)}`;
    case "streak":
      return `<b>SEQUÊNCIA 🔥🔥🔥</b>\n\nEstamos com ${e.count} greens seguidos!\nFica ligado no próximo sinal.`;
  }
}
