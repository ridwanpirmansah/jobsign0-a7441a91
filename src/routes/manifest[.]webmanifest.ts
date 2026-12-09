import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase-env";
import { manifestIconsForBranding } from "@/lib/branding-manifest";

export const Route = createFileRoute("/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async () => {
        const key = getSupabasePublishableKey();
        const supabase = createClient<Database>(getSupabaseUrl(), key, {
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
          global: {
            fetch: (input, init) => {
              const headers = new Headers(init?.headers);
              if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
                headers.delete("Authorization");
              }
              headers.set("apikey", key);
              return fetch(input, { ...init, headers });
            },
          },
        });
        const { data } = await supabase
          .from("app_branding")
          .select("logo_url,favicon_url")
          .eq("id", 1)
          .maybeSingle();
        const branding = { logoUrl: data?.logo_url ?? null, faviconUrl: data?.favicon_url ?? null };
        const manifest = {
          id: "/",
          name: "Neon Workflow",
          short_name: "Neon Workflow",
          description: "Sistem manajemen produksi neon sign & upah karyawan borongan/harian.",
          start_url: "/",
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#0f172a",
          orientation: "portrait-primary",
          icons: manifestIconsForBranding(branding),
        };
        return new Response(JSON.stringify(manifest), {
          headers: {
            "Content-Type": "application/manifest+json",
            "Cache-Control": "public, max-age=0, must-revalidate",
          },
        });
      },
    },
  },
});
