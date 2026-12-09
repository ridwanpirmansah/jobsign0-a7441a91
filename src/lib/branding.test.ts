import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FAVICON_URL, resolveFaviconUrl, validateBrandingFile } from "./branding";

describe("validateBrandingFile", () => {
  test("menerima PNG, JPG, dan WebP hingga 2 MB", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      assert.equal(validateBrandingFile({ type, size: 2 * 1024 * 1024 }), null);
    }
  });

  test("menolak format di luar PNG, JPG, dan WebP", () => {
    assert.equal(
      validateBrandingFile({ type: "image/svg+xml", size: 1000 }),
      "Gunakan gambar PNG, JPG, atau WebP",
    );
  });

  test("menolak gambar kosong atau lebih dari 2 MB", () => {
    assert.equal(validateBrandingFile({ type: "image/png", size: 0 }), "Berkas gambar kosong");
    assert.equal(
      validateBrandingFile({ type: "image/png", size: 2 * 1024 * 1024 + 1 }),
      "Ukuran gambar maksimal 2 MB",
    );
  });
});

describe("resolveFaviconUrl", () => {
  test("favicon khusus didahulukan", () => {
    assert.equal(resolveFaviconUrl({ logoUrl: "/logo", faviconUrl: "/favicon" }), "/favicon");
  });

  test("favicon mengikuti logo jika favicon khusus kosong", () => {
    assert.equal(resolveFaviconUrl({ logoUrl: "/logo", faviconUrl: null }), "/logo");
  });

  test("favicon bawaan dipakai jika belum ada unggahan", () => {
    assert.equal(resolveFaviconUrl({ logoUrl: null, faviconUrl: null }), DEFAULT_FAVICON_URL);
  });
});
