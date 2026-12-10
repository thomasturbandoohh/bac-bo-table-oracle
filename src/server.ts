import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

type WaitUntilCtx = { waitUntil: (p: Promise<unknown>) => void };
const TICK_PATH = "/api/public/bot/tick";

// The robot keeps running in the background after the scheduler's request returns:
// each run loops ~27s, then re-invokes itself; the per-minute schedule restarts a broken chain.
async function maybeHandleBotTick(request: Request, ctx: unknown): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== TICK_PATH || request.method !== "POST") return null;
  const waitUntil = (ctx as Partial<WaitUntilCtx> | null)?.waitUntil;
  if (typeof waitUntil !== "function") return null;
  const { authenticateCronRequest } = await import("./integrations/supabase/cron-auth");
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  const auth = request.headers.get("authorization") ?? "";
  const job = (async () => {
    try {
      const { runBot } = await import("./lib/bot.server");
      const result = await runBot(url.origin, 27_000);
      if (result === "ok") {
        await fetch(`${url.origin}${TICK_PATH}`, {
          method: "POST",
          headers: { authorization: auth, "content-type": "application/json" },
          body: "{}",
        });
      }
    } catch (error) {
      console.error(error);
    }
  })();
  waitUntil.call(ctx, job);
  return Response.json({ accepted: true }, { status: 202 });
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const tick = await maybeHandleBotTick(request, ctx);
    if (tick) return tick;
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
