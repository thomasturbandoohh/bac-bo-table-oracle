import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { sendEntry } from "@/lib/bot.server";
const cfg = { bot_token: "test", chat_id: "test", lynx_key: "test", bet_url: "https://example.com" };
afterEach(() => vi.unstubAllGlobals());
describe("Telegram entry delivery", () => {
  it("rejects an entry when text was not delivered", async () => {
    const fetcher = vi.fn().mockResolvedValue({ json: async () => ({ ok: false, description: "denied" }) });
    vi.stubGlobal("fetch", fetcher);
    await expect(sendEntry(cfg, "https://example.com", "player", "banker")).rejects.toThrow("não confirmou");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("accepts a confirmed text entry", async () => {
    const fetcher = vi.fn().mockResolvedValue({ json: async () => ({ ok: true, result: { message_id: 1 } }) });
    vi.stubGlobal("fetch", fetcher);
    await expect(sendEntry(cfg, "https://example.com", "banker", "player")).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetcher.mock.calls[0]?.[1] as { body?: string })?.body ?? "{}");
    expect(body.text).toContain("ENTRADA");
    expect(body.reply_markup.inline_keyboard[0][0].text).toBe("🎰 APOSTAR AQUI");
  });
});
