export type BrandingLike = {
  logoUrl: string | null;
  faviconUrl: string | null;
};

export type HomeScreenIcon = {
  src: string;
  sizes: "192x192" | "512x512";
  type: "image/png";
  purpose: "any";
};

function brandingVersion(url: string | null): string | null {
  return url?.match(/[?&]v=(\d+)/)?.[1] ?? null;
}

export function resolveManifestUrl(branding: BrandingLike): string {
  const version = brandingVersion(branding.logoUrl) ?? brandingVersion(branding.faviconUrl);
  return version ? `/manifest.webmanifest?v=${version}` : "/manifest.webmanifest";
}

export function resolveHomeScreenIcon(branding: BrandingLike): string {
  if (branding.logoUrl) {
    return branding.logoUrl.replace("/logo.png?", "/app-icon-512.png?");
  }
  return branding.faviconUrl ?? "/icon-192.png";
}

export function manifestIconsForBranding(branding: BrandingLike): HomeScreenIcon[] {
  if (branding.logoUrl) {
    return [
      { src: branding.logoUrl.replace("/logo.png?", "/app-icon-192.png?"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: resolveHomeScreenIcon(branding), sizes: "512x512", type: "image/png", purpose: "any" },
    ];
  }
  if (branding.faviconUrl) {
    return [{ src: branding.faviconUrl, sizes: "512x512", type: "image/png", purpose: "any" }];
  }
  return [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  ];
}
