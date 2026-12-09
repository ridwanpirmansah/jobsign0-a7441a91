CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;
REVOKE EXECUTE ON FUNCTION public.is_staff(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;

-- Move bodies to internal implementations, expose role-checked wrappers with the same names.
ALTER FUNCTION public.get_active_pipeline() RENAME TO get_active_pipeline_impl;
ALTER FUNCTION public.get_order_history(integer) RENAME TO get_order_history_impl;
ALTER FUNCTION public.get_project_detail_for_worker(uuid) RENAME TO get_project_detail_for_worker_impl;
ALTER FUNCTION public.get_repairable_orders() RENAME TO get_repairable_orders_impl;
ALTER FUNCTION public.mark_ready_pickup_by_resi(text) RENAME TO mark_ready_pickup_by_resi_impl;
REVOKE EXECUTE ON FUNCTION public.get_active_pipeline_impl() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_order_history_impl(integer) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_project_detail_for_worker_impl(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_repairable_orders_impl() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mark_ready_pickup_by_resi_impl(text) FROM public, anon, authenticated;

CREATE FUNCTION public.get_active_pipeline()
RETURNS TABLE(project_id uuid, project_code text, project_title text, customer_name text, total_points integer, deadline date, order_id uuid, order_no text, order_status text, co_date date, ekspedisi text, no_resi text, ready_pickup_at timestamptz, picked_up_at timestamptz, packing_kayu boolean, use_outdoor boolean, has_cut boolean, has_potong boolean, has_solder boolean, has_kabel boolean, has_tempel boolean, cut_qty numeric, potong_qty numeric, solder_qty numeric, kabel_qty numeric, tempel_qty numeric, current_step text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_active_pipeline_impl();
END $$;

CREATE FUNCTION public.get_order_history(_limit integer DEFAULT 500)
RETURNS TABLE(order_id uuid, order_no text, no_resi text, ekspedisi text, username text, kota text, text_neon text, co_date date, ready_pickup_at timestamptz, picked_up_at timestamptz, order_status text, projects jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_order_history_impl(_limit);
END $$;

CREATE FUNCTION public.get_project_detail_for_worker(_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN public.get_project_detail_for_worker_impl(_project_id);
END $$;

CREATE FUNCTION public.get_repairable_orders()
RETURNS TABLE(id uuid, order_no text, text_neon text, username text, kota text, status text, project_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN QUERY SELECT * FROM public.get_repairable_orders_impl();
END $$;

CREATE FUNCTION public.mark_ready_pickup_by_resi(_no_resi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  RETURN public.mark_ready_pickup_by_resi_impl(_no_resi);
END $$;

REVOKE EXECUTE ON FUNCTION public.get_active_pipeline(), public.get_order_history(integer), public.get_project_detail_for_worker(uuid), public.get_repairable_orders(), public.mark_ready_pickup_by_resi(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_active_pipeline(), public.get_order_history(integer), public.get_project_detail_for_worker(uuid), public.get_repairable_orders(), public.mark_ready_pickup_by_resi(text) TO authenticated, service_role;

-- Internal only (called from triggers / scheduled jobs)
REVOKE EXECUTE ON FUNCTION public.close_projects_for_order(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_projects_for_order(uuid) TO service_role;

-- Self-dealing guards: a non-owner may not touch pay-affecting records of their own employee profile.
CREATE OR REPLACE FUNCTION public.is_own_employee(_employee_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.employees WHERE id = _employee_id AND profile_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_own_employee(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_own_employee(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_employee_self_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.profile_id = auth.uid()
     AND (TG_OP = 'INSERT' OR OLD.profile_id IS DISTINCT FROM NEW.profile_id
          OR OLD.daily_wage IS DISTINCT FROM NEW.daily_wage OR OLD.hourly_rate IS DISTINCT FROM NEW.hourly_rate)
     AND NOT public.has_role(auth.uid(), 'owner') THEN
    RAISE EXCEPTION 'Hanya owner yang boleh mengatur data karyawan milik akun sendiri';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_employee_self_link BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.guard_employee_self_link();

-- Direct writes only (check-in flows run inside SECURITY DEFINER functions).
CREATE OR REPLACE FUNCTION public.guard_self_pay_records()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _emp uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
BEGIN
  IF session_user IS NOT NULL AND current_setting('request.jwt.claim.role', true) = 'authenticated'
     AND public.is_own_employee(_emp) AND NOT public.has_role(auth.uid(), 'owner') THEN
    RAISE EXCEPTION 'Hanya owner yang boleh mengubah data ini untuk akun sendiri';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER guard_self_payroll BEFORE INSERT OR UPDATE OR DELETE ON public.payrolls
  FOR EACH ROW EXECUTE FUNCTION public.guard_self_pay_records();

CREATE OR REPLACE FUNCTION public.guard_self_attendance()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _emp uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
BEGIN
  -- current_user is 'authenticated' only for direct API writes, not inside definer functions such as check-in.
  IF current_user = 'authenticated' AND public.is_own_employee(_emp) AND NOT public.has_role(auth.uid(), 'owner') THEN
    RAISE EXCEPTION 'Hanya owner yang boleh mengubah absensi akun sendiri';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER guard_self_attendance BEFORE INSERT OR UPDATE OR DELETE ON public.attendances
  FOR EACH ROW EXECUTE FUNCTION public.guard_self_attendance();

CREATE OR REPLACE FUNCTION public.guard_self_job_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'owner') OR NOT public.is_own_employee(NEW.employee_id) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN RAISE EXCEPTION 'Job log sendiri harus menunggu persetujuan'; END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.amount IS DISTINCT FROM OLD.amount
        OR NEW.rate_id IS DISTINCT FROM OLD.rate_id OR OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Tidak boleh menyetujui atau mengubah nominal job log sendiri';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_self_job_log BEFORE INSERT OR UPDATE ON public.job_logs
  FOR EACH ROW EXECUTE FUNCTION public.guard_self_job_log();

-- Job rates: only owner may write.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='job_rates' AND cmd <> 'SELECT' LOOP
    EXECUTE format('DROP POLICY %I ON public.job_rates', p.policyname);
  END LOOP;
END $$;
CREATE POLICY "owner manage rates" ON public.job_rates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'owner')) WITH CHECK (public.has_role(auth.uid(), 'owner'));