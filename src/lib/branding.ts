import { supabase } from "@/integrations/supabase/client";

export type AppBranding = {
  logoUrl: string | null;
  faviconUrl: string | null;
};

export const DEFAULT_BRANDING: AppBranding = { logoUrl: null, faviconUrl: null };
export const BRANDING_QUERY_KEY = ["app-branding"] as const;
export const DEFAULT_FAVICON_URL = "/icon-192.png";

const ACCEPTED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type BrandingFileLike = { type: string; size: number };

export function validateBrandingFile(file: BrandingFileLike): string | null {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) return "Gunakan gambar PNG, JPG, atau WebP";
  if (file.size <= 0) return "Berkas gambar kosong";
  if (file.size > MAX_IMAGE_BYTES) return "Ukuran gambar maksimal 2 MB";
  return null;
}

export function resolveFaviconUrl(branding: AppBranding): string {
  return branding.faviconUrl ?? branding.logoUrl ?? DEFAULT_FAVICON_URL;
}

export async function fetchBranding(): Promise<AppBranding> {
  const { data, error } = await supabase
    .from("app_branding")
    .select("logo_url,favicon_url")
    .eq("id", 1)
    .single();
  if (error) throw new Error(error.message);
  return { logoUrl: data.logo_url, faviconUrl: data.favicon_url };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Gambar tidak dapat dibaca"));
    };
    image.src = objectUrl;
  });
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Gambar tidak dapat diproses"));
    }, "image/png");
  });
}

export async function prepareBrandingImage(
  file: File,
  kind: "logo" | "favicon" | "app-icon-192" | "app-icon-512",
): Promise<Blob> {
  const validationError = validateBrandingFile(file);
  if (validationError) throw new Error(validationError);
  const image = await loadImage(file);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Browser tidak mendukung pemrosesan gambar");

  const squareSize = kind === "favicon" || kind === "app-icon-512" ? 512 : kind === "app-icon-192" ? 192 : null;
  if (squareSize) {
    canvas.width = squareSize;
    canvas.height = squareSize;
    const scale = Math.min(squareSize / image.naturalWidth, squareSize / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(
      image,
      Math.round((squareSize - width) / 2),
      Math.round((squareSize - height) / 2),
      width,
      height,
    );
  } else {
    const scale = Math.min(1, 1024 / image.naturalWidth, 1024 / image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  }
  return canvasToPng(canvas);
}

export async function uploadBrandingImage(kind: "logo" | "favicon", file: File): Promise<string> {
  const assets = kind === "logo"
    ? await Promise.all([
        prepareBrandingImage(file, "logo").then((image) => ({ path: "logo.png", image })),
        prepareBrandingImage(file, "app-icon-192").then((image) => ({ path: "app-icon-192.png", image })),
        prepareBrandingImage(file, "app-icon-512").then((image) => ({ path: "app-icon-512.png", image })),
      ])
    : [{ path: "favicon.png", image: await prepareBrandingImage(file, "favicon") }];

  const results = await Promise.all(
    assets.map(async (asset) => ({
      path: asset.path,
      result: await supabase.storage.from("branding").upload(asset.path, asset.image, {
        contentType: "image/png",
        upsert: true,
      }),
    })),
  );
  const failed = results.find((entry) => entry.result.error);
  if (failed?.result.error) {
    throw new Error(`Gagal mengunggah ${kind === "logo" ? "logo" : "favicon"}: ${failed.result.error.message}`);
  }
  return `/api/public/branding/${kind}.png?v=${Date.now()}`;
}

export async function removeBrandingImages(): Promise<void> {
  const { error } = await supabase.storage
    .from("branding")
    .remove(["logo.png", "favicon.png", "app-icon-192.png", "app-icon-512.png"]);
  if (error) throw new Error(error.message);
}
