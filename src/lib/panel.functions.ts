import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const keySchema = z.string().trim().min(4).max(200);

async function sha256(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function checkKey(key: string): Promise<boolean> {
  const db = await admin();
  const { data } = await db.from("bot_config").select("access_key_hash").eq("id", 1).single();
  return !!data?.access_key_hash && data.access_key_hash === (await sha256(key));
}

/** Zera placar e sinal aberto — permite recomeçar a contagem do zero. */
async function resetBotState(db: Awaited<ReturnType<typeof admin>>) {
  await db
    .from("bot_state")
    .update({
      open_signal: null,
      wait_rounds: 0,
      greens: 0,
      reds: 0,
      streak: 0,
      last_round_id: null,
      last_settled_at: null,
      locked_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
}

export const getPanel = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ key: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: cfg } = await db.from("bot_config").select("*").eq("id", 1).single();
    const hasKey = !!cfg?.access_key_hash;
    const authorized = hasKey && !!data.key && cfg?.access_key_hash === (await sha256(data.key));
    if (!authorized || !cfg) return { hasKey, authorized: false as const };

    const { data: st } = await db.from("bot_state").select("greens, reds, streak").eq("id", 1).single();
    return {
      hasKey,
      authorized: true as const,
      running: cfg.running,
      saved: { botToken: !!cfg.bot_token, chatId: !!cfg.chat_id, lynxKey: !!cfg.lynx_key, betUrl: !!cfg.bet_url },
      score: { greens: st?.greens ?? 0, reds: st?.reds ?? 0, streak: st?.streak ?? 0 },
    };
  });

export const login = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ key: keySchema }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const hash = await sha256(data.key);
    // The first key ever entered becomes the access key.
    const { data: claimed } = await db.from("bot_config").update({ access_key_hash: hash }).eq("id", 1).is("access_key_hash", null).select("id");
    if (claimed?.length) return { ok: true, created: true };
    return { ok: await checkKey(data.key), created: false };
  });

export const startBot = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        key: keySchema,
        botToken: z.string().trim().max(200),
        chatId: z.string().trim().max(100),
        lynxKey: z.string().trim().max(200),
        betUrl: z.string().trim().max(1000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!(await checkKey(data.key))) return { ok: false, error: "Key de acesso inválida." };
    const db = await admin();
    const { data: cur } = await db.from("bot_config").select("*").eq("id", 1).single();
    const botToken = data.botToken || cur?.bot_token || "";
    const chatId = data.chatId || cur?.chat_id || "";
    const lynxKey = data.lynxKey || cur?.lynx_key || "";
    const betUrl = data.betUrl || cur?.bet_url || "";
    if (!botToken || !chatId || !lynxKey || !betUrl) return { ok: false, error: "Preencha todos os campos." };
    if (!/^https?:\/\/\S+$/i.test(betUrl)) return { ok: false, error: "O link de apostas precisa começar com https://" };
    if (!lynxKey.startsWith("sk-lynx")) return { ok: false, error: "A key da LynxMetrics começa com sk-lynx." };

    const { telegram, lynxFetch } = await import("@/lib/bot.server");
    const me = await telegram(botToken, "getChat", { chat_id: chatId });
    if (!me.ok) return { ok: false, error: "Não consegui acessar o canal. Confira o token do bot, o chat ID e se o bot é admin do canal." };
    const lx = await lynxFetch(lynxKey, "/latest");
    if (!lx.ok) return { ok: false, error: `A LynxMetrics recusou a key (erro ${lx.status}).` };

    await db.from("bot_config").update({ bot_token: botToken, chat_id: chatId, lynx_key: lynxKey, bet_url: betUrl, running: true, updated_at: new Date().toISOString() }).eq("id", 1);
    // Liga sempre com placar e sinais zerados
    await resetBotState(db);
    return { ok: true, error: null };
  });

export const stopBot = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ key: keySchema }).parse(d))
  .handler(async ({ data }) => {
    if (!(await checkKey(data.key))) return { ok: false };
    const db = await admin();
    await db.from("bot_config").update({ running: false }).eq("id", 1);
    await db.from("bot_state").update({ open_signal: null, wait_rounds: 0 }).eq("id", 1);
    return { ok: true };
  });

/** Reinicia placar e estado de sinais para 0 (pode usar com o robô ligado ou desligado). */
export const resetSignals = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ key: keySchema }).parse(d))
  .handler(async ({ data }) => {
    if (!(await checkKey(data.key))) return { ok: false, error: "Key de acesso inválida." };
    const db = await admin();
    await resetBotState(db);
    return { ok: true, error: null };
  });
