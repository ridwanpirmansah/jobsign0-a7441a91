CREATE OR REPLACE FUNCTION public.mark_ready_pickup_by_resi(_no_resi text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE ord RECORD; resi text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Harus login';
  END IF;
  resi := btrim(COALESCE(_no_resi,''));
  IF resi = '' THEN RAISE EXCEPTION 'No Resi wajib diisi'; END IF;

  SELECT * INTO ord
  FROM public.orders
  WHERE no_resi = resi
    AND status IN ('active','return')
    AND consumed_at IS NULL
    AND order_no !~* '^(RS|DR)-'
  ORDER BY created_at DESC
  LIMIT 1;

  IF ord.id IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.orders WHERE no_resi = resi) THEN
      RAISE EXCEPTION 'Resi % hanya ditemukan pada Ready Stock/Draft, bukan pesanan aktif', resi;
    END IF;
    RAISE EXCEPTION 'Resi % tidak ditemukan di data order', resi;
  END IF;
  IF ord.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'Paket sudah diambil kurir pada %', to_char(ord.picked_up_at,'DD Mon YYYY HH24:MI');
  END IF;
  UPDATE public.orders
    SET ready_pickup_at = COALESCE(ready_pickup_at, now()), updated_at = now()
    WHERE id = ord.id;
  INSERT INTO public.shipment_events(order_id, event, actor_id, note)
    VALUES (ord.id, 'ready_pickup', auth.uid(), NULL);
  RETURN jsonb_build_object(
    'order_id', ord.id, 'order_no', ord.order_no,
    'ekspedisi', ord.ekspedisi, 'no_resi', ord.no_resi,
    'already_ready', ord.ready_pickup_at IS NOT NULL
  );
END $function$;

CREATE OR REPLACE FUNCTION public.courier_pickup(_no_resi text, _note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE ord RECORD; resi text;
BEGIN
  IF NOT public.has_role(auth.uid(),'kurir') AND NOT public.is_admin_or_owner(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: hanya kurir';
  END IF;
  resi := btrim(COALESCE(_no_resi,''));
  IF resi = '' THEN RAISE EXCEPTION 'No Resi wajib diisi'; END IF;

  SELECT * INTO ord
  FROM public.orders
  WHERE no_resi = resi
    AND status IN ('active','return')
    AND consumed_at IS NULL
    AND order_no !~* '^(RS|DR)-'
  ORDER BY created_at DESC
  LIMIT 1;

  IF ord.id IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.orders WHERE no_resi = resi) THEN
      RAISE EXCEPTION 'Resi % hanya ditemukan pada Ready Stock/Draft, bukan pesanan aktif', resi;
    END IF;
    RAISE EXCEPTION 'Resi tidak ditemukan';
  END IF;
  IF ord.ready_pickup_at IS NULL THEN
    RAISE EXCEPTION 'Paket belum ditandai siap pickup oleh admin';
  END IF;
  IF ord.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'Paket sudah diambil pada %', to_char(ord.picked_up_at,'DD Mon YYYY HH24:MI');
  END IF;
  UPDATE public.orders
    SET picked_up_at = now(), picked_up_by = auth.uid(), updated_at = now()
    WHERE id = ord.id;
  INSERT INTO public.shipment_events(order_id, event, actor_id, note)
    VALUES (ord.id, 'picked_up', auth.uid(), _note);
  RETURN jsonb_build_object('order_id', ord.id, 'order_no', ord.order_no, 'ekspedisi', ord.ekspedisi);
END $function$;

CREATE OR REPLACE FUNCTION public.lookup_order_by_resi(_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE ord RECORD; q text;
BEGIN
  q := btrim(COALESCE(_query,''));
  IF q = '' THEN RETURN NULL; END IF;
  SELECT o.*, p.id AS proj_id
    INTO ord
    FROM public.orders o
    LEFT JOIN public.projects p ON p.parent_order_id = o.id
    WHERE o.no_resi = q OR lower(o.no_resi) = lower(q) OR lower(o.order_no) = lower(q)
    ORDER BY
      CASE
        WHEN o.status IN ('active','return')
          AND o.consumed_at IS NULL
          AND o.order_no !~* '^(RS|DR)-' THEN 0
        ELSE 1
      END,
      o.created_at DESC
    LIMIT 1;
  IF ord.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'order_id', ord.id,
    'order_no', ord.order_no,
    'status', ord.status,
    'no_resi', ord.no_resi,
    'ekspedisi', ord.ekspedisi,
    'text_neon', ord.text_neon,
    'username', ord.username,
    'kota', ord.kota,
    'co_date', ord.co_date,
    'ready_pickup_at', ord.ready_pickup_at,
    'picked_up_at', ord.picked_up_at,
    'project_id', ord.proj_id
  );
END $function$;