import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAppAuth } from "@/lib/app-auth";
import type { AppBranding } from "@/lib/branding";

const logoUrlSchema = z.string().regex(/^\/api\/public\/branding\/logo\.png\?v=\d+$/).nullable();
const faviconUrlSchema = z.string().regex(/^\/api\/public\/branding\/favicon\.png\?v=\d+$/).nullable();

const brandingSchema = z.object({
  logoUrl: logoUrlSchema,
  faviconUrl: faviconUrlSchema,
});

export const updateBranding = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((data: unknown) => brandingSchema.parse(data))
  .handler(async ({ data, context }): Promise<AppBranding> => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("is_admin_or_owner", {
      _user_id: context.userId,
    });
    if (roleError || !allowed) throw new Error("Hanya admin atau owner yang dapat mengubah logo dan favicon");

    const { error } = await context.supabase
      .from("app_branding")
      .update({ logo_url: data.logoUrl, favicon_url: data.faviconUrl })
      .eq("id", 1)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data;
  });
