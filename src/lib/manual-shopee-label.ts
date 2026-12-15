export const MAX_MANUAL_SHOPEE_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_MANUAL_SHOPEE_PDF_BASE64_LENGTH = 14_000_000;

/** Hanya order Shopee manual yang boleh menerima unggahan PDF; nomor resi tidak disyaratkan. */
export function canUploadManualShopeeLabel(source: string, shopeeShopId?: string | null): boolean {
  return source === "shopee" && !shopeeShopId;
}

export function manualShopeePdfError(file: { name: string; type: string; size: number }): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
    return "File resi harus berupa PDF";
  }
  if (file.size <= 0) return "File PDF kosong";
  if (file.size > MAX_MANUAL_SHOPEE_PDF_BYTES) return "Ukuran PDF maksimal 10 MB";
  return null;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Gagal membaca file PDF"));
    reader.readAsDataURL(file);
  });
}

/** Verifikasi signature PDF tanpa bergantung pada API Node agar aman di Worker. */
export function hasPdfSignature(base64: string): boolean {
  try {
    return atob(base64.slice(0, 16)).startsWith("%PDF-");
  } catch {
    return false;
  }
}
