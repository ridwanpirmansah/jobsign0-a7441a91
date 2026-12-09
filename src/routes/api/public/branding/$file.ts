import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const brandingFileSchema = z.enum(["logo.png", "favicon.png", "app-icon-192.png", "app-icon-512.png"]);

export const Route = createFileRoute("/api/public/branding/$file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const parsed = brandingFileSchema.safeParse(params.file);
        if (!parsed.success) return new Response("Not found", { status: 404 });

        const { getAdminClient } = await import("@/lib/admin-client.server");
        const { data, error } = await getAdminClient().storage.from("branding").download(parsed.data);
        if (error || !data) {
          // Missing generated home-screen icon must never break install: fall back to the default icon.
          if (parsed.data.startsWith("app-icon-")) {
            const size = parsed.data.includes("512") ? "512" : "192";
            return new Response(null, {
              status: 302,
              headers: { Location: `/icon-${size}.png`, "Cache-Control": "no-store" },
            });
          }
          return new Response("Not found", { status: 404 });
        }

        return new Response(data, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
