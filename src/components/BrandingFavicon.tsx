import { useEffect } from "react";
import { useBranding } from "@/hooks/useBranding";
import { resolveFaviconUrl } from "@/lib/branding";

function setIconLink(rel: string, href: string, sizes?: string) {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.type = "image/png";
  link.href = href;
  if (sizes) link.sizes = sizes;
}

export function BrandingFavicon() {
  const { data } = useBranding();
  const faviconUrl = resolveFaviconUrl(data ?? { logoUrl: null, faviconUrl: null });

  useEffect(() => {
    setIconLink("icon", faviconUrl);
    setIconLink("apple-touch-icon", faviconUrl, "192x192");
  }, [faviconUrl]);

  return null;
}
