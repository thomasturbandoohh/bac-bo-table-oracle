import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { sendEntry } from "@/lib/bot.server";
const cfg = { bot_token: "test", chat_id: "test", lynx_key: "test", bet_url: "https://example.com" };
afterEach(() => vi.unstubAllGlobals());
describe("Telegram entry delivery", () => {
  it("rejects an entry when neither image nor text was delivered", async () => {
    const fetcher = vi.fn().mockResolvedValue({ json: async () => ({ ok: false, description: "denied" }) });
    vi.stubGlobal("fetch", fetcher);
    await expect(sendEntry(cfg, "https://example.com", "player", "banker")).rejects.toThrow("não confirmou");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("accepts a confirmed text fallback if the image fails", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ ok: false, description: "image" }) })
      .mockResolvedValueOnce({ json: async () => ({ ok: true, result: { message_id: 1 } }) });
    vi.stubGlobal("fetch", fetcher);
    await expect(sendEntry(cfg, "https://example.com", "banker", "player")).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("does not duplicate a successfully delivered image", async () => {
    const fetcher = vi.fn().mockResolvedValue({ json: async () => ({ ok: true, result: { message_id: 2 } }) });
    vi.stubGlobal("fetch", fetcher);
    await sendEntry(cfg, "https://example.com", "player", "tie");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
