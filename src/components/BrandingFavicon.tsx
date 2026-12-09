import { useEffect } from "react";
import { useBranding } from "@/hooks/useBranding";
import { resolveFaviconUrl } from "@/lib/branding";
import { resolveHomeScreenIcon, resolveManifestUrl } from "@/lib/branding-manifest";

function setIconLink(rel: string, href: string, sizes: string) {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.type = "image/png";
  link.href = href;
  link.sizes = sizes;
}

function setManifestLink(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "manifest";
    document.head.appendChild(link);
  }
  link.href = href;
}

export function BrandingFavicon() {
  const { data } = useBranding();
  const branding = data ?? { logoUrl: null, faviconUrl: null };
  const faviconUrl = resolveFaviconUrl(branding);
  const homeScreenIcon = resolveHomeScreenIcon(branding);
  const manifestUrl = resolveManifestUrl(branding);

  useEffect(() => {
    setIconLink("icon", faviconUrl, "any");
    setIconLink("apple-touch-icon", homeScreenIcon, branding.logoUrl || branding.faviconUrl ? "512x512" : "192x192");
    setManifestLink(manifestUrl);
  }, [faviconUrl, homeScreenIcon, manifestUrl, branding.logoUrl]);

  return null;
}
