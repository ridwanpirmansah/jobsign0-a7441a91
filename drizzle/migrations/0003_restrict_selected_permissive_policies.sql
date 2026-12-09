CREATE OR REPLACE FUNCTION public.get_attendance_location_settings()
RETURNS TABLE (
  workshop_lat double precision,
  workshop_lng double precision,
  radius_meters integer,
  enforce_location boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  RETURN QUERY
    SELECT s.workshop_lat, s.workshop_lng, s.radius_meters, s.enforce_location
    FROM public.attendance_settings AS s
    WHERE s.id = 1;
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_attendance_location_settings() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_attendance_location_settings() TO authenticated;

DROP POLICY "authenticated read attendance settings meta" ON public.attendance_settings;
CREATE POLICY "authenticated read attendance settings meta"
ON public.attendance_settings
FOR SELECT
TO authenticated
USING (public.is_admin_or_owner(auth.uid()));

DROP POLICY shopping_notes_select_authenticated ON public.shopping_notes;
CREATE POLICY shopping_notes_select_authenticated
ON public.shopping_notes
FOR SELECT
TO authenticated
USING (
  public.is_admin_or_owner(auth.uid())
  OR created_by = auth.uid()
  OR purchased_by = auth.uid()
);

DROP POLICY shopping_notes_update_own_or_admin ON public.shopping_notes;
CREATE POLICY shopping_notes_update_own_or_admin
ON public.shopping_notes
FOR UPDATE
TO authenticated
USING (
  public.is_admin_or_owner(auth.uid())
  OR created_by = auth.uid()
  OR purchased_by = auth.uid()
)
WITH CHECK (
  public.is_admin_or_owner(auth.uid())
  OR (
    created_by = auth.uid()
    AND status IN ('pending', 'purchased')
    AND (
      (status = 'pending' AND purchased_by IS NULL)
      OR (status = 'purchased' AND purchased_by = auth.uid())
    )
  )
);

DROP POLICY "auth read orders" ON public.orders;
CREATE POLICY "auth read orders"
ON public.orders
FOR SELECT
TO authenticated
USING (
  public.is_admin_or_owner(auth.uid())
  OR created_by = auth.uid()
  OR (
    public.has_role(auth.uid(), 'karyawan')
    AND status IN ('active', 'return')
  )
);

DROP POLICY "auth read rates" ON public.job_rates;
CREATE POLICY "auth read rates"
ON public.job_rates
FOR SELECT
TO authenticated
USING (
  public.is_admin_or_owner(auth.uid())
  OR active = true
);