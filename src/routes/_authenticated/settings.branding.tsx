import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, RotateCcw, Save, Upload, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBranding } from "@/hooks/useBranding";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { updateBranding } from "@/lib/branding.functions";
import {
  BRANDING_QUERY_KEY,
  removeBrandingImages,
  resolveFaviconUrl,
  uploadBrandingImage,
  validateBrandingFile,
  type AppBranding,
} from "@/lib/branding";

export const Route = createFileRoute("/_authenticated/settings/branding")({
  component: BrandingSettingsPage,
  head: () => ({
    meta: [
      { title: "Logo & Favicon | Neon Workflow" },
      { name: "description", content: "Unggah logo aplikasi dan favicon yang berlaku untuk seluruh pengguna." },
      { property: "og:title", content: "Logo & Favicon | Neon Workflow" },
      { property: "og:description", content: "Unggah logo aplikasi dan favicon yang berlaku untuk seluruh pengguna." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function useFilePreview(file: File | null) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview;
}

type UploadFieldProps = {
  id: string;
  title: string;
  description: string;
  file: File | null;
  currentUrl: string | null;
  previewUrl: string | null;
  inputKey: number;
  disabled: boolean;
  onChange: (file: File | null) => void;
};

function UploadField({
  id,
  title,
  description,
  file,
  currentUrl,
  previewUrl,
  inputKey,
  disabled,
  onChange,
}: UploadFieldProps) {
  const shownUrl = previewUrl ?? currentUrl;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4 rounded-lg border bg-muted/30 p-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border bg-background">
            {shownUrl ? (
              <img src={shownUrl} alt={`Pratinjau ${title}`} className="h-full w-full object-contain" />
            ) : (
              <Zap className="h-8 w-8 text-primary" />
            )}
          </div>
          <div className="min-w-0 text-sm">
            <p className="font-medium">{file ? file.name : currentUrl ? "Gambar saat ini" : "Menggunakan bawaan"}</p>
            <p className="mt-1 text-xs text-muted-foreground">Pratinjau ditampilkan dalam bingkai persegi.</p>
          </div>
        </div>
        <div>
          <Label htmlFor={id}>Pilih gambar</Label>
          <Input
            key={`${id}-${inputKey}`}
            id={id}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={disabled}
            className="mt-1 cursor-pointer"
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              if (!selected) return onChange(null);
              const error = validateBrandingFile(selected);
              if (error) {
                toast.error(error);
                event.target.value = "";
                return onChange(null);
              }
              onChange(selected);
            }}
          />
          <p className="mt-1 text-xs text-muted-foreground">PNG, JPG, atau WebP. Maksimal 2 MB.</p>
        </div>
        {file && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Batal memilih gambar
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function BrandingSettingsPage() {
  const queryClient = useQueryClient();
  const { data: me } = useCurrentUser();
  const { data: branding, isLoading } = useBranding();
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [faviconFile, setFaviconFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const logoPreview = useFilePreview(logoFile);
  const faviconPreview = useFilePreview(faviconFile);
  const canManage = me?.role === "owner" || me?.role === "admin";

  const current = branding ?? { logoUrl: null, faviconUrl: null };
  const currentFavicon = resolveFaviconUrl(current);

  const onSaved = (saved: AppBranding) => {
    queryClient.setQueryData(BRANDING_QUERY_KEY, saved);
    setLogoFile(null);
    setFaviconFile(null);
    setInputKey((value) => value + 1);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const logoUrl = logoFile ? await uploadBrandingImage("logo", logoFile) : current.logoUrl;
      const faviconUrl = faviconFile ? await uploadBrandingImage("favicon", faviconFile) : current.faviconUrl;
      return updateBranding({ data: { logoUrl, faviconUrl } });
    },
    onSuccess: (saved) => {
      onSaved(saved);
      toast.success("Logo dan favicon berlaku untuk seluruh pengguna");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      const saved = await updateBranding({ data: { logoUrl: null, faviconUrl: null } });
      await removeBrandingImages().catch(() => undefined);
      return saved;
    },
    onSuccess: (saved) => {
      onSaved(saved);
      toast.success("Logo dan favicon kembali ke bawaan");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (me && !canManage) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader><CardTitle>Pengaturan khusus admin atau owner</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">Anda tetap melihat logo yang sudah ditetapkan, tetapi tidak dapat mengubahnya.</CardContent>
      </Card>
    );
  }

  const busy = isLoading || saveMutation.isPending || resetMutation.isPending;

  return (
    <div className="edge-to-edge mx-auto max-w-3xl space-y-4 p-0 sm:p-4">
      <div className="flex items-center gap-3 px-3 pt-3 sm:px-0 sm:pt-0">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-primary-foreground shadow">
          <ImageIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Logo & Favicon</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Sesuaikan identitas aplikasi untuk seluruh pengguna.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <UploadField
          id="logo-upload"
          title="Logo aplikasi"
          description="Tampil di sidebar dan halaman masuk."
          file={logoFile}
          currentUrl={current.logoUrl}
          previewUrl={logoPreview}
          inputKey={inputKey}
          disabled={busy}
          onChange={setLogoFile}
        />
        <UploadField
          id="favicon-upload"
          title="Favicon"
          description="Ikon kecil pada tab browser. Jika kosong, otomatis mengikuti logo."
          file={faviconFile}
          currentUrl={currentFavicon}
          previewUrl={faviconPreview}
          inputKey={inputKey}
          disabled={busy}
          onChange={setFaviconFile}
        />
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 pt-6">
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={busy || (!logoFile && !faviconFile)}
          >
            <Save className="mr-2 h-4 w-4" />
            {saveMutation.isPending ? "Menyimpan..." : "Simpan untuk Semua"}
          </Button>
          <Button
            variant="outline"
            onClick={() => resetMutation.mutate()}
            disabled={busy || (!current.logoUrl && !current.faviconUrl && !logoFile && !faviconFile)}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            {resetMutation.isPending ? "Memulihkan..." : "Gunakan Bawaan"}
          </Button>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Upload className="h-3 w-3" /> Ikon layar utama juga dibuat otomatis. iPhone dapat memerlukan pemasangan ulang.
          </span>
        </CardContent>
      </Card>
    </div>
  );
}
