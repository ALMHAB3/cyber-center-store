create or replace function public.receive_inventory_shipment_usd_idempotent(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_existing_payload jsonb;
  v_receipt_id uuid;
  v_items_for_receive jsonb := '[]'::jsonb;
  v_item jsonb;
  v_normalized_item jsonb;
  v_sku text;
  v_match_id bigint;
  v_match_active boolean;
  v_matched_existing_items integer := 0;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_idempotency_key is null then raise exception 'معرّف طلب الشحنة مطلوب'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_idempotency_key::text, 0)
  );

  v_payload := pg_catalog.jsonb_build_object(
    'supplier_id', p_supplier_id,
    'invoice_ref', coalesce(p_invoice_ref, ''),
    'received_on', p_received_on,
    'shipping_cost_usd', p_shipping_cost_usd,
    'customs_cost_usd', p_customs_cost_usd,
    'notes', coalesce(p_notes, ''),
    'items', p_items
  );

  select receipt_id, request_payload
    into v_receipt_id, v_existing_payload
  from private.inventory_receipt_idempotency
  where idempotency_key = p_idempotency_key;
  if found then
    if v_existing_payload is distinct from v_payload then
      raise exception 'معرّف الشحنة مستخدم لبيانات مختلفة؛ حدّث الصفحة قبل إعادة المحاولة';
    end if;
    return pg_catalog.jsonb_build_object('receipt_id', v_receipt_id, 'already_processed', true);
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'أضف صنفاً واحداً على الأقل إلى الشحنة';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_normalized_item := v_item;
    if nullif(v_item ->> 'product_id', '') is null
       and jsonb_typeof(v_item -> 'new_product') = 'object' then
      v_sku := nullif(trim(v_item -> 'new_product' ->> 'sku'), '');
      if v_sku is not null then
        v_match_id := null;
        v_match_active := null;
        select id, is_active
          into v_match_id, v_match_active
        from public.products
        where sku = v_sku
        for update;
        if found then
          if not v_match_active then
            raise exception 'المنتج المطابق لرمز SKU غير نشط؛ اختر منتجاً نشطاً';
          end if;
          v_normalized_item := pg_catalog.jsonb_build_object(
            'product_id', v_match_id,
            'quantity', v_item -> 'quantity',
            'unit_cost_usd', v_item -> 'unit_cost_usd'
          );
          v_matched_existing_items := v_matched_existing_items + 1;
        end if;
      end if;
    end if;
    v_items_for_receive := v_items_for_receive || pg_catalog.jsonb_build_array(v_normalized_item);
  end loop;

  v_receipt_id := public.receive_inventory_shipment_usd(
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    v_items_for_receive
  );

  insert into private.inventory_receipt_idempotency (idempotency_key, receipt_id, request_payload)
  values (p_idempotency_key, v_receipt_id, v_payload);

  return pg_catalog.jsonb_build_object(
    'receipt_id', v_receipt_id,
    'already_processed', false,
    'matched_existing_items', v_matched_existing_items
  );
end;
$$;

notify pgrst, 'reload schema';
