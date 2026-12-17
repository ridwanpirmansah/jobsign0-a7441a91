-- 1. Role lookups: callers may only check themselves unless admin/owner or a trusted server context.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
      _user_id = auth.uid()
      OR COALESCE(auth.jwt() ->> 'role', 'service_role') = 'service_role'
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','owner'))
    )
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_owner(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
      _user_id = auth.uid()
      OR COALESCE(auth.jwt() ->> 'role', 'service_role') = 'service_role'
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','owner'))
    )
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin','owner'))
$$;

-- 2. Internal-only functions: no client execution.
REVOKE EXECUTE ON FUNCTION public.refresh_order_from_items(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.close_projects_after_pickup_delay() FROM PUBLIC, anon, authenticated;

-- 3. Worker RPCs become staff-checked wrappers around *_impl.
ALTER FUNCTION public.get_available_projects() RENAME TO get_available_projects_impl;
REVOKE EXECUTE ON FUNCTION public.get_available_projects_impl() FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.get_available_projects()
RETURNS TABLE(id uuid, code text, title text, status project_status, total_points integer, claimed_points numeric, remaining_points numeric, parent_order_id uuid, order_no text, order_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_available_projects_impl();
END $$;
REVOKE EXECUTE ON FUNCTION public.get_available_projects() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_projects() TO authenticated, service_role;

ALTER FUNCTION public.get_project_rate_availability(uuid) RENAME TO get_project_rate_availability_impl;
REVOKE EXECUTE ON FUNCTION public.get_project_rate_availability_impl(uuid) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.get_project_rate_availability(_project_id uuid)
RETURNS TABLE(rate_id uuid, rate_name text, unit text, rate_per_unit numeric, total_points integer, claimed_points numeric, remaining_points numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_project_rate_availability_impl(_project_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.get_project_rate_availability(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_rate_availability(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_attendance_location_settings()
RETURNS TABLE(workshop_lat double precision, workshop_lng double precision, radius_meters integer, enforce_location boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  RETURN QUERY
    SELECT s.workshop_lat, s.workshop_lng, s.radius_meters, s.enforce_location
    FROM public.attendance_settings AS s
    WHERE s.id = 1;
END $$;

-- 4. Admins cannot approve or re-price their own job logs.
CREATE OR REPLACE FUNCTION public.approve_job_log(_id uuid, _status text, _qty numeric DEFAULT NULL::numeric, _amount numeric DEFAULT NULL::numeric)
RETURNS job_logs LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE row public.job_logs;
BEGIN
  IF NOT public.is_admin_or_owner(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: hanya admin/owner';
  END IF;
  IF NOT public.has_role(auth.uid(), 'owner') AND EXISTS (
    SELECT 1 FROM public.job_logs jl JOIN public.employees e ON e.id = jl.employee_id
    WHERE jl.id = _id AND e.profile_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Hanya owner yang boleh menyetujui job log milik akun sendiri';
  END IF;
  IF _status NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Status tidak valid';
  END IF;
  IF _qty IS NOT NULL THEN
    IF _qty <= 0 THEN RAISE EXCEPTION 'Qty harus lebih dari 0'; END IF;
    UPDATE public.job_logs SET qty = _qty WHERE id = _id;
  END IF;
  IF _amount IS NOT NULL THEN
    IF _amount < 0 THEN RAISE EXCEPTION 'Nominal tidak boleh negatif'; END IF;
    UPDATE public.job_logs SET amount = _amount WHERE id = _id;
  END IF;
  UPDATE public.job_logs
     SET status = _status::job_log_status, approved_by = auth.uid(), approved_at = now()
   WHERE id = _id
   RETURNING * INTO row;
  RETURN row;
END $$;

-- 5. Admins cannot change any pay field of their own employee record.
CREATE OR REPLACE FUNCTION public.guard_employee_self_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (NEW.profile_id = auth.uid() OR (TG_OP = 'UPDATE' AND OLD.profile_id = auth.uid()))
     AND (TG_OP = 'INSERT' OR OLD.profile_id IS DISTINCT FROM NEW.profile_id
          OR OLD.daily_wage IS DISTINCT FROM NEW.daily_wage OR OLD.hourly_rate IS DISTINCT FROM NEW.hourly_rate
          OR OLD.pay_unit IS DISTINCT FROM NEW.pay_unit OR OLD.type IS DISTINCT FROM NEW.type)
     AND NOT public.has_role(auth.uid(), 'owner') THEN
    RAISE EXCEPTION 'Hanya owner yang boleh mengatur data karyawan milik akun sendiri';
  END IF;
  RETURN NEW;
END $$;

-- 6. Orders: creator access no longer outlives the staff role.
DROP POLICY "auth read orders" ON public.orders;
CREATE POLICY "auth read orders" ON public.orders FOR SELECT TO authenticated
USING (
  public.is_admin_or_owner(auth.uid())
  OR (public.has_role(auth.uid(), 'karyawan'::app_role) AND status = ANY (ARRAY['active'::text, 'return'::text]))
);

-- 7. Projects: contract value is readable only through an admin/owner function.
REVOKE ALL ON public.projects FROM anon;
REVOKE SELECT ON public.projects FROM authenticated;
GRANT SELECT (id, code, customer_id, title, description, deadline, status, total_points, created_at, updated_at, parent_order_id)
  ON public.projects TO authenticated;

CREATE FUNCTION public.get_project_contract_values()
RETURNS TABLE(project_id uuid, contract_value numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_admin_or_owner(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT p.id, p.contract_value FROM public.projects p;
END $$;
REVOKE EXECUTE ON FUNCTION public.get_project_contract_values() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_contract_values() TO authenticated, service_role;