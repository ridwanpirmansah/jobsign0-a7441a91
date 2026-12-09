CREATE TABLE public.app_branding (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  logo_url text CHECK (logo_url IS NULL OR length(logo_url) <= 160),
  favicon_url text CHECK (favicon_url IS NULL OR length(favicon_url) <= 160),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT ON public.app_branding TO anon;
GRANT SELECT, UPDATE ON public.app_branding TO authenticated;
GRANT ALL ON public.app_branding TO service_role;

ALTER TABLE public.app_branding ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read app branding"
ON public.app_branding
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Admins and owners can update app branding"
ON public.app_branding
FOR UPDATE
TO authenticated
USING (public.is_admin_or_owner(auth.uid()))
WITH CHECK (public.is_admin_or_owner(auth.uid()));

CREATE TRIGGER update_app_branding_updated_at
BEFORE UPDATE ON public.app_branding
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.app_branding (id) VALUES (1);

CREATE POLICY "Admins and owners can read branding files"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'branding' AND public.is_admin_or_owner(auth.uid()));

CREATE POLICY "Admins and owners can upload branding files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png')
  AND public.is_admin_or_owner(auth.uid())
);

CREATE POLICY "Admins and owners can replace branding files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png')
  AND public.is_admin_or_owner(auth.uid())
)
WITH CHECK (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png')
  AND public.is_admin_or_owner(auth.uid())
);

CREATE POLICY "Admins and owners can remove branding files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png')
  AND public.is_admin_or_owner(auth.uid())
);