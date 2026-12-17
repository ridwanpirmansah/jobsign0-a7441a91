import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/hooks/sync-projects")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Only the managed scheduler may call this hook.
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        try {
          const { runProjectSync } = await import("@/lib/sheet-sync.server");
          const result = await runProjectSync();
          return Response.json(result);
        } catch (e: any) {
          console.error("sync-projects hook error", e);
          return new Response(
            JSON.stringify({ ok: false, error: "sync failed" }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
      },
    },
  },
});
