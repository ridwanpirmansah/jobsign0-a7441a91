import { describe, expect, it } from "vitest";
import {
  canUploadManualShopeeLabel,
  hasPdfSignature,
  manualShopeePdfError,
} from "./manual-shopee-label";

const pdf = { name: "resi-shopee.pdf", type: "application/pdf", size: 250_000 };

describe("unggah resi Shopee manual", () => {
  it("menerima order Shopee manual tanpa memerlukan nomor resi", () => {
    expect(canUploadManualShopeeLabel("shopee", null)).toBe(true);
    expect(manualShopeePdfError(pdf)).toBeNull();
  });

  it("menolak order dari toko Shopee yang sudah terintegrasi", () => {
    expect(canUploadManualShopeeLabel("shopee", "123456")).toBe(false);
  });

  it("hanya menerima PDF tidak kosong dengan ukuran maksimal 10 MB", () => {
    expect(manualShopeePdfError({ ...pdf, name: "resi.jpg", type: "image/jpeg" })).toBe("File resi harus berupa PDF");
    expect(manualShopeePdfError({ ...pdf, size: 0 })).toBe("File PDF kosong");
    expect(manualShopeePdfError({ ...pdf, size: 10 * 1024 * 1024 + 1 })).toBe("Ukuran PDF maksimal 10 MB");
  });

  it("memeriksa signature isi PDF, bukan hanya nama file", () => {
    expect(hasPdfSignature("JVBERi0xLjcK")).toBe(true);
    expect(hasPdfSignature("aW1hZ2Ugc2FuZ2F0")).toBe(false);
  });
});
