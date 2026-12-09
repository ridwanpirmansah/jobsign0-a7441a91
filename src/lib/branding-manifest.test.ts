import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { manifestIconsForBranding, resolveHomeScreenIcon, resolveManifestUrl } from "./branding-manifest";

describe("ikon layar utama mengikuti versi logo", () => {
  const branding = {
    logoUrl: "/api/public/branding/logo.png?v=123",
    faviconUrl: "/api/public/branding/favicon.png?v=456",
  };

  test("manifest memakai versi logo agar perubahan terdeteksi", () => {
    assert.equal(resolveManifestUrl(branding), "/manifest.webmanifest?v=123");
  });

  test("ikon 192 dan 512 memakai versi logo yang sama", () => {
    assert.deepEqual(
      manifestIconsForBranding(branding).map((icon) => icon.src),
      [
        "/api/public/branding/app-icon-192.png?v=123",
        "/api/public/branding/app-icon-512.png?v=123",
      ],
    );
  });

  test("ikon sentuh iPhone memakai gambar persegi dari logo", () => {
    assert.equal(resolveHomeScreenIcon(branding), "/api/public/branding/app-icon-512.png?v=123");
  });
});

describe("ikon bawaan dan fallback", () => {
  test("tanpa logo, favicon menjadi ikon layar utama", () => {
    const branding = { logoUrl: null, faviconUrl: "/api/public/branding/favicon.png?v=456" };
    assert.equal(resolveHomeScreenIcon(branding), branding.faviconUrl);
    assert.equal(resolveManifestUrl(branding), "/manifest.webmanifest?v=456");
  });

  test("tanpa unggahan, ikon bawaan tetap dipakai", () => {
    const branding = { logoUrl: null, faviconUrl: null };
    assert.equal(resolveManifestUrl(branding), "/manifest.webmanifest");
    assert.deepEqual(
      manifestIconsForBranding(branding).map((icon) => icon.src),
      ["/icon-192.png", "/icon-512.png"],
    );
  });
});
