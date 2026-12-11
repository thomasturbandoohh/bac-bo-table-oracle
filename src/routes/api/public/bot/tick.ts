import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Managed minute watchdog; the route starts a request-scoped background loop.
export const Route = createFileRoute("/api/public/bot/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { handleBotTick } = await import("@/lib/bot-loop.server");
        return handleBotTick(request);
      },
    },
  },
});
