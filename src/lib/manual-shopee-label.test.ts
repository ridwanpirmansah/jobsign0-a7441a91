import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  canUploadManualShopeeLabel,
  hasPdfSignature,
  manualShopeePdfError,
} from "./manual-shopee-label";

const pdf = { name: "resi-shopee.pdf", type: "application/pdf", size: 250_000 };

describe("unggah resi Shopee manual", () => {
  test("menerima order Shopee manual tanpa memerlukan nomor resi", () => {
    assert.equal(canUploadManualShopeeLabel("shopee", null), true);
    assert.equal(manualShopeePdfError(pdf), null);
  });

  test("menolak order dari toko Shopee yang sudah terintegrasi", () => {
    assert.equal(canUploadManualShopeeLabel("shopee", "123456"), false);
  });

  test("hanya menerima PDF tidak kosong dengan ukuran maksimal 10 MB", () => {
    assert.equal(manualShopeePdfError({ ...pdf, name: "resi.jpg", type: "image/jpeg" }), "File resi harus berupa PDF");
    assert.equal(manualShopeePdfError({ ...pdf, size: 0 }), "File PDF kosong");
    assert.equal(manualShopeePdfError({ ...pdf, size: 10 * 1024 * 1024 + 1 }), "Ukuran PDF maksimal 10 MB");
  });

  test("memeriksa signature isi PDF, bukan hanya nama file", () => {
    assert.equal(hasPdfSignature("JVBERi0xLjcK"), true);
    assert.equal(hasPdfSignature("aW1hZ2Ugc2FuZ2F0"), false);
  });
});
