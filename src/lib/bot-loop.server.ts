import { runBot } from "./bot.server";

const TICK_PATH = "/api/public/bot/tick";
type Background = (job: Promise<unknown>) => void;

// The hosting adapter does not pass Workers' ctx into TanStack's server entry.
// Import its request-scoped waitUntil instead; local Node uses the short inline pass.
export async function handleBotTick(request: Request): Promise<Response> {
  let background: Background | null = null;
  try {
    const runtime: string = "cloudflare:workers";
    const workers = await import(/* @vite-ignore */ runtime) as { waitUntil: Background };
    background = workers.waitUntil;
  } catch {
    // Local development has no Workers execution context.
  }
  const origin = new URL(request.url).origin;
  if (!background) {
    const result = await runBot(origin, 4000);
    return Response.json({ result });
  }
  const authorization = request.headers.get("authorization") ?? "";
  background((async () => {
    try {
      const result = await runBot(origin, 25_000);
      console.info(`[bot] cycle ${result}`);
      if (result === "ok") {
        const response = await fetch(`${origin}${TICK_PATH}`, {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) console.error(`[bot] next cycle HTTP ${response.status}`);
        await response.body?.cancel();
      }
    } catch (error) {
      // Never log fetch errors containing Telegram token URLs.
      console.error("[bot] cycle failed", error instanceof Error ? error.message : "unknown error");
    }
  })());
  return Response.json({ accepted: true }, { status: 202 });
}
