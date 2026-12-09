CREATE OR REPLACE FUNCTION public.guard_self_pay_records()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _emp uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
BEGIN
  IF current_user = 'authenticated' AND public.is_own_employee(_emp) AND NOT public.has_role(auth.uid(), 'owner') THEN
    RAISE EXCEPTION 'Hanya owner yang boleh mengubah data gaji akun sendiri';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;