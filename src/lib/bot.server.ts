// Server-only robot: reads Bac Bo Live rounds, runs the strategy and posts to Telegram.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import blueAsset from "@/assets/signal-blue.jpg.asset.json";
import redAsset from "@/assets/signal-red.jpg.asset.json";
import { applyRounds, decideEntry, entryText, eventText, type BotState, type OpenSignal, type Outcome, type Round } from "./strategy";

const LYNX = "https://api.lynxmetrics.com/v1/bacbo-live";
const FRESH_MS = 20_000;

type Config = { bot_token: string; chat_id: string; lynx_key: string; bet_url: string };

type LynxRound = {
  id: string;
  settledAt: string;
  outcome: string;
  data?: { player?: { score?: number }; banker?: { score?: number } };
};

function toRound(x: LynxRound): Round | null {
  const o = x.outcome;
  if (o !== "player" && o !== "banker" && o !== "tie") return null;
  return { id: x.id, settledAt: x.settledAt, outcome: o as Outcome, player: x.data?.player?.score ?? 0, banker: x.data?.banker?.score ?? 0 };
}

export async function lynxFetch(key: string, path: string): Promise<Response> {
  return fetch(`${LYNX}${path}`, { headers: { "x-api-key": key } });
}

async function fetchHistory(key: string): Promise<Round[]> {
  const res = await lynxFetch(key, "/results?limit=120");
  if (!res.ok) throw new Error(`LynxMetrics ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { data: LynxRound[] };
  return body.data.map(toRound).filter((r): r is Round => r !== null).reverse();
}

export async function telegram(token: string, method: string, payload: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await res.json()) as { ok: boolean; description?: string; result?: { message_id?: number } };
  if (!body.ok) console.error(`Telegram ${method} failed: ${body.description ?? res.status}`);
  if (body.ok && (method === "sendMessage" || method === "sendPhoto")) {
    console.info(`[bot] Telegram ${method} delivered message ${body.result?.message_id ?? "unknown"}`);
  }
  return body;
}

function betButton(url: string) {
  return { inline_keyboard: [[{ text: "🎰 APOSTAR AQUI", url }]] };
}

export async function sendEntry(cfg: Config, origin: string, side: "player" | "banker", last: Outcome) {
  const caption = entryText(side, last);
  const asset = side === "player" ? blueAsset : redAsset;
  const photo = `${origin}${asset.url}`;
  const r = await telegram(cfg.bot_token, "sendPhoto", { chat_id: cfg.chat_id, photo, caption, parse_mode: "HTML", reply_markup: betButton(cfg.bet_url) });
  if (!r.ok) {
    const fallback = await telegram(cfg.bot_token, "sendMessage", { chat_id: cfg.chat_id, text: caption, parse_mode: "HTML", reply_markup: betButton(cfg.bet_url) });
    if (!fallback.ok) throw new Error("Telegram não confirmou a entrega da entrada.");
  }
}

async function acquireLock(seconds: number): Promise<boolean> {
  const now = new Date();
  const until = new Date(now.getTime() + seconds * 1000).toISOString();
  const { data } = await supabaseAdmin
    .from("bot_state")
    .update({ locked_until: until })
    .eq("id", 1)
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select("id");
  return (data?.length ?? 0) > 0;
}

async function releaseLock() {
  await supabaseAdmin.from("bot_state").update({ locked_until: null }).eq("id", 1);
}

async function loadConfig(): Promise<Config | null> {
  const { data } = await supabaseAdmin.from("bot_config").select("*").eq("id", 1).single();
  if (!data?.running || !data.bot_token || !data.chat_id || !data.lynx_key || !data.bet_url) return null;
  return { bot_token: data.bot_token, chat_id: data.chat_id, lynx_key: data.lynx_key, bet_url: data.bet_url };
}

/** One pass: resolve the open signal with new rounds, then maybe open a new one. Returns the newest round id. */
async function processOnce(cfg: Config, origin: string): Promise<string | null> {
  const history = await fetchHistory(cfg.lynx_key);
  const newest = history.at(-1);
  if (!newest) throw new Error("LynxMetrics retornou histórico sem rodadas válidas.");
  const { data: row } = await supabaseAdmin.from("bot_state").select("*").eq("id", 1).single();
  if (!row) return newest.id;

  let state: BotState = {
    openSignal: (row.open_signal as OpenSignal | null) ?? null,
    waitRounds: row.wait_rounds,
    greens: row.greens,
    reds: row.reds,
    streak: row.streak,
  };

  let fresh: Round[] = [];
  if (row.last_round_id) {
    const idx = history.findIndex((r) => r.id === row.last_round_id);
    fresh = idx >= 0 ? history.slice(idx + 1) : history.filter((r) => r.settledAt > (row.last_settled_at ?? ""));
  }
  // An open signal only resolves with rounds after the one it was sent on.
  if (state.openSignal) {
    const baseIdx = history.findIndex((r) => r.id === state.openSignal?.baseId);
    if (baseIdx >= 0) fresh = fresh.filter((r) => history.indexOf(r) > baseIdx);
  }

  const { state: next, events } = applyRounds(state, fresh);
  state = next;
  for (const e of events) {
    const withButton = e.type === "gale";
    await telegram(cfg.bot_token, "sendMessage", {
      chat_id: cfg.chat_id,
      text: eventText(e),
      parse_mode: "HTML",
      ...(withButton ? { reply_markup: betButton(cfg.bet_url) } : {}),
    });
  }

  const isFresh = Date.now() - new Date(newest.settledAt).getTime() < FRESH_MS;
  if (!state.openSignal && state.waitRounds === 0 && row.last_round_id && fresh.length > 0 && isFresh) {
    const side = decideEntry(history);
    if (side) {
      await sendEntry(cfg, origin, side, newest.outcome);
      state.openSignal = { side, stage: 0, baseId: newest.id };
    }
  }

  await supabaseAdmin
    .from("bot_state")
    .update({
      last_round_id: newest.id,
      last_settled_at: newest.settledAt,
      open_signal: state.openSignal,
      wait_rounds: state.waitRounds,
      greens: state.greens,
      reds: state.reds,
      streak: state.streak,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  console.info(`[bot] processed round ${newest.id} settled ${newest.settledAt}; signal ${state.openSignal ? "open" : "none"}`);
  return newest.id;
}

/** Runs the robot for up to `budgetMs`, waking on every new round. */
export async function runBot(origin: string, budgetMs: number): Promise<string> {
  const start = Date.now();
  if (!(await acquireLock(Math.ceil(budgetMs / 1000) + 15))) return "busy";
  try {
    let cfg = await loadConfig();
    if (!cfg) return "off";
    let lastId = await processOnce(cfg, origin);
    while (Date.now() - start < budgetMs - 3000) {
      const wait = Math.min(20, Math.floor((budgetMs - (Date.now() - start)) / 1000) - 2);
      if (wait < 2) break;
      const res = await lynxFetch(cfg.lynx_key, `/latest?wait=${wait}${lastId ? `&after=${encodeURIComponent(lastId)}` : ""}`);
      if (res.status === 429) break;
      await res.body?.cancel();
      cfg = await loadConfig();
      if (!cfg) return "off";
      lastId = await processOnce(cfg, origin);
    }
    return "ok";
  } finally {
    await releaseLock();
  }
}
