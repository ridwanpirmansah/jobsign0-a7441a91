CREATE OR REPLACE FUNCTION public.get_project_detail_for_worker(_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  result := public.get_project_detail_for_worker_impl(_project_id);
  IF result IS NOT NULL AND NOT public.is_admin_or_owner(auth.uid()) THEN
    result := result #- '{project,contract_value}';
  END IF;
  RETURN result;
END $$;