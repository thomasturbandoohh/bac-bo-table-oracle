import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Scheduled every minute. src/server.ts serves this path itself on Workers (background loop);
// this handler is the fallback that runs one short pass inline.
export const Route = createFileRoute("/api/public/bot/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { runBot } = await import("@/lib/bot.server");
        const result = await runBot(new URL(request.url).origin, 4000);
        return Response.json({ result });
      },
    },
  },
});
