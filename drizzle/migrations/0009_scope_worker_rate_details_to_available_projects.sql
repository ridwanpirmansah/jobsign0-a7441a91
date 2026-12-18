CREATE OR REPLACE FUNCTION public.get_project_rate_availability(_project_id uuid)
RETURNS TABLE(rate_id uuid, rate_name text, unit text, rate_per_unit numeric, total_points integer, claimed_points numeric, remaining_points numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF NOT public.is_admin_or_owner(auth.uid()) AND NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = _project_id AND (
      p.status IN ('active','draft') OR EXISTS (
        SELECT 1 FROM public.project_assignments pa JOIN public.employees e ON e.id = pa.employee_id
        WHERE pa.project_id = p.id AND e.profile_id = auth.uid()
      )
    )
  ) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_project_rate_availability_impl(_project_id);
END $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
      _user_id = auth.uid()
      OR auth.role() = 'service_role'
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','owner'))
    )
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
CREATE OR REPLACE FUNCTION public.is_admin_or_owner(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (
      _user_id = auth.uid()
      OR auth.role() = 'service_role'
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','owner'))
    )
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin','owner'))
$$;