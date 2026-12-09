DROP POLICY "Admins and owners can read branding files" ON storage.objects;
CREATE POLICY "Admins and owners can read branding files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png', 'app-icon-192.png', 'app-icon-512.png')
  AND public.is_admin_or_owner(auth.uid())
);

DROP POLICY "Admins and owners can upload branding files" ON storage.objects;
CREATE POLICY "Admins and owners can upload branding files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png', 'app-icon-192.png', 'app-icon-512.png')
  AND public.is_admin_or_owner(auth.uid())
);

DROP POLICY "Admins and owners can replace branding files" ON storage.objects;
CREATE POLICY "Admins and owners can replace branding files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png', 'app-icon-192.png', 'app-icon-512.png')
  AND public.is_admin_or_owner(auth.uid())
)
WITH CHECK (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png', 'app-icon-192.png', 'app-icon-512.png')
  AND public.is_admin_or_owner(auth.uid())
);

DROP POLICY "Admins and owners can remove branding files" ON storage.objects;
CREATE POLICY "Admins and owners can remove branding files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'branding'
  AND name IN ('logo.png', 'favicon.png', 'app-icon-192.png', 'app-icon-512.png')
  AND public.is_admin_or_owner(auth.uid())
);