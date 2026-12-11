import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ run: vi.fn(), wait: vi.fn() }));
vi.mock("@/lib/bot.server", () => ({ runBot: mocks.run }));
vi.mock("cloudflare:workers", () => ({ waitUntil: mocks.wait }));
import { handleBotTick } from "@/lib/bot-loop.server";
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });
const request = () => new Request("https://example.com/api/public/bot/tick", { method: "POST", headers: { authorization: "Bearer test" } });
describe("background robot loop", () => {
  it("acknowledges without waiting for the cycle", async () => {
    mocks.run.mockReturnValue(new Promise(() => {}));
    const response = await handleBotTick(request());
    expect(response.status).toBe(202);
    expect(mocks.wait).toHaveBeenCalledTimes(1);
    expect(mocks.run).toHaveBeenCalledWith("https://example.com", 25_000);
  });
  it("does not restart when the robot is off", async () => {
    mocks.run.mockResolvedValue("off");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await handleBotTick(request());
    await mocks.wait.mock.calls[0]?.[0];
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("restarts a successful cycle with the same authenticated caller", async () => {
    mocks.run.mockResolvedValue("ok");
    const fetcher = vi.fn().mockResolvedValue(new Response("{}")); vi.stubGlobal("fetch", fetcher);
    await handleBotTick(request());
    await mocks.wait.mock.calls[0]?.[0];
    expect(fetcher).toHaveBeenCalledWith("https://example.com/api/public/bot/tick", expect.objectContaining({ method: "POST", headers: { authorization: "Bearer test", "content-type": "application/json" } }));
  });
});
