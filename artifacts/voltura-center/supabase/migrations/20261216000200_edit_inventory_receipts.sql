create or replace function public.edit_inventory_receipt(
  p_receipt_id uuid,
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt public.inventory_receipts%rowtype;
  v_supplier_id bigint;
  v_rate numeric;
  v_current_rate numeric;
  v_paid bigint;
  v_goods_usd numeric(20, 2);
  v_goods_lyd bigint;
  v_shipping_lyd bigint;
  v_customs_lyd bigint;
  v_total_usd numeric(20, 2);
  v_total_lyd bigint;
  v_total_quantity bigint;
  v_line_count integer;
  v_index integer := 0;
  v_allocated_usd numeric(20, 2) := 0;
  v_allocated_lyd bigint := 0;
  v_item jsonb;
  v_calculated_items jsonb := '[]'::jsonb;
  v_product_name text;
  v_product_id bigint;
  v_variant_id bigint;
  v_quantity integer;
  v_unit_cost_usd numeric(20, 2);
  v_unit_cost_lyd bigint;
  v_goods_line_usd numeric(20, 2);
  v_goods_line_lyd bigint;
  v_extra_line_usd numeric(20, 2);
  v_extra_line_lyd bigint;
  v_landed_line_usd numeric(20, 2);
  v_landed_line_lyd bigint;
  v_edit_ref text;
  v_delta record;
  v_current_stock integer;
  v_variant_active boolean;
  v_value_lyd numeric;
  v_stock integer;
  v_product_ids bigint[];
  v_items_unchanged boolean;
  v_item_identity_unchanged boolean;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتعديل فواتير الشحن';
  end if;
  if p_receipt_id is null or p_supplier_id is null or p_received_on is null then
    raise exception 'أدخل بيانات الفاتورة المطلوبة';
  end if;
  if char_length(coalesce(p_invoice_ref, '')) > 120 or char_length(coalesce(p_notes, '')) > 1000 then
    raise exception 'رقم الفاتورة أو الملاحظات أطول من المسموح';
  end if;
  if p_shipping_cost_usd is null or p_customs_cost_usd is null
     or p_shipping_cost_usd < 0 or p_customs_cost_usd < 0
     or round(p_shipping_cost_usd * 100) <> p_shipping_cost_usd * 100
     or round(p_customs_cost_usd * 100) <> p_customs_cost_usd * 100 then
    raise exception 'تكاليف الشحن والجمارك يجب أن تكون بالدولار وبحد أقصى سنتين';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضف صنفاً واحداً على الأقل إلى الفاتورة';
  end if;

  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then
    raise exception 'فاتورة الشحن غير موجودة';
  end if;
  v_rate := v_receipt.exchange_rate;
  v_item_identity_unchanged :=
    jsonb_array_length(p_items) = (
      select count(*) from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
    and not exists (
      select 1
      from jsonb_array_elements(p_items) e
      where not exists (
        select 1
        from public.inventory_receipt_items old_item
        where old_item.receipt_id = p_receipt_id
          and old_item.product_id = (e ->> 'product_id')::bigint
          and old_item.variant_id is not distinct from nullif(e ->> 'variant_id', '')::bigint
          and old_item.quantity = (e ->> 'quantity')::integer
      )
    );
  if coalesce(v_rate, 0) <= 0 then
    if p_supplier_id is distinct from v_receipt.supplier_id
       or p_received_on is distinct from v_receipt.received_on
       or not v_item_identity_unchanged then
      raise exception 'هذه فاتورة قديمة؛ يمكن تعديل رقمها وملاحظاتها فقط';
    end if;
    update public.inventory_receipts
    set invoice_ref = nullif(trim(p_invoice_ref), ''),
        notes = nullif(trim(p_notes), '')
    where id = p_receipt_id;
    return;
  end if;
  select usd_to_lyd into v_current_rate
  from public.store_settings
  where id = 1;
  if coalesce(v_current_rate, 0) <= 0 then
    raise exception 'سعر الصرف الحالي غير مضبوط';
  end if;

  if p_supplier_id is distinct from v_receipt.supplier_id
     and not exists (
       select 1 from public.accounting_suppliers
       where id = p_supplier_id and is_active
     ) then
    raise exception 'المورد الجديد غير موجود أو غير نشط';
  end if;

  select coalesce(v_receipt.paid_before_system_lyd, 0) + coalesce(sum(amount_lyd), 0)
    into v_paid
  from public.supplier_payments
  where receipt_id = p_receipt_id;

  if exists (
    select 1
    from jsonb_array_elements(p_items) e
    where coalesce((e ->> 'product_id')::bigint, 0) <= 0
       or coalesce((e ->> 'quantity')::integer, 0) <= 0
       or coalesce((e ->> 'quantity')::integer, 0) > 1000000
       or coalesce((e ->> 'unit_cost_usd')::numeric, -1) < 0
       or round(coalesce((e ->> 'unit_cost_usd')::numeric, -1) * 100)
            <> coalesce((e ->> 'unit_cost_usd')::numeric, -1) * 100
       or coalesce((e ->> 'unit_cost_usd')::numeric, -1) > 1000000
       or (nullif(e ->> 'variant_id', '') is not null and (e ->> 'variant_id')::bigint <= 0)
  ) then
    raise exception 'بيانات المنتج أو الكمية أو التكلفة غير صحيحة';
  end if;

  if exists (
    select 1
    from (
      select
        (e ->> 'product_id')::bigint as product_id,
        coalesce(nullif(e ->> 'variant_id', '')::bigint, 0) as variant_id
      from jsonb_array_elements(p_items) e
      group by 1, 2
      having count(*) > 1
    ) duplicates
  ) then
    raise exception 'لا تكرر المنتج أو اللون نفسه في الفاتورة';
  end if;

  select
    coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_cost_usd')::numeric), 0)::numeric(20, 2),
    coalesce(sum((e ->> 'quantity')::bigint * round((e ->> 'unit_cost_usd')::numeric * v_rate)::bigint), 0)::bigint,
    coalesce(sum((e ->> 'quantity')::bigint), 0)::bigint,
    count(*)::integer
  into v_goods_usd, v_goods_lyd, v_total_quantity, v_line_count
  from jsonb_array_elements(p_items) e;

  if v_total_quantity <= 0 or v_total_quantity > 100000000 then
    raise exception 'إجمالي كمية الفاتورة غير صحيح';
  end if;
  v_shipping_lyd := round(p_shipping_cost_usd * v_rate)::bigint;
  v_customs_lyd := round(p_customs_cost_usd * v_rate)::bigint;
  v_total_usd := v_goods_usd + p_shipping_cost_usd + p_customs_cost_usd;
  v_total_lyd := v_goods_lyd + v_shipping_lyd + v_customs_lyd;
  if v_total_usd > 1000000000000
     or v_total_lyd > 9007199254740991 then
    raise exception 'إجمالي الفاتورة أكبر من الحد المسموح';
  end if;
  if v_total_lyd < v_paid then
    raise exception 'لا يمكن خفض الفاتورة إلى أقل من المبلغ المسدد';
  end if;

  select array_agg(distinct product_id)
  into v_product_ids
  from (
    select product_id from public.inventory_receipt_items where receipt_id = p_receipt_id
    union
    select (e ->> 'product_id')::bigint from jsonb_array_elements(p_items) e
  ) affected;

  perform id from public.products where id = any(v_product_ids) for update;
  if cardinality(v_product_ids) <> (
    select count(distinct id)::integer from public.products where id = any(v_product_ids)
  ) then
    raise exception 'أحد المنتجات في الفاتورة غير موجود';
  end if;
  perform id
  from public.product_variants
  where id in (
    select variant_id from public.inventory_receipt_items
    where receipt_id = p_receipt_id and variant_id is not null
    union
    select nullif(e ->> 'variant_id', '')::bigint
    from jsonb_array_elements(p_items) e
    where nullif(e ->> 'variant_id', '') is not null
  )
  for update;

  v_items_unchanged :=
    jsonb_array_length(p_items) = (
      select count(*) from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
    and not exists (
      select 1
      from jsonb_array_elements(p_items) e
      where not exists (
        select 1
        from public.inventory_receipt_items old_item
        where old_item.receipt_id = p_receipt_id
          and old_item.product_id = (e ->> 'product_id')::bigint
          and old_item.variant_id is not distinct from nullif(e ->> 'variant_id', '')::bigint
          and old_item.quantity = (e ->> 'quantity')::integer
          and old_item.unit_cost_usd is not distinct from (e ->> 'unit_cost_usd')::numeric
      )
    );

  if exists (
    select 1
    from public.inventory_movements m
    where m.product_id = any(v_product_ids)
      and m.quantity_delta < 0
      and m.effective_on >= v_receipt.received_on
  ) then
    if not v_items_unchanged
       or p_supplier_id is distinct from v_receipt.supplier_id
       or p_received_on is distinct from v_receipt.received_on
       or p_shipping_cost_usd is distinct from v_receipt.shipping_cost_usd
       or p_customs_cost_usd is distinct from v_receipt.customs_cost_usd then
      raise exception 'لا يمكن تعديل الأصناف أو تكلفتها بعد وجود حركة مخزون سالبة؛ يمكن تعديل رقم الفاتورة والملاحظات فقط';
    end if;
    update public.inventory_receipts
    set invoice_ref = nullif(trim(p_invoice_ref), ''),
        notes = nullif(trim(p_notes), '')
    where id = p_receipt_id;
    return;
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) e
    left join public.products p on p.id = (e ->> 'product_id')::bigint
    where p.id is null
       or (
         not p.is_active
         and not exists (
           select 1 from public.inventory_receipt_items old_item
           where old_item.receipt_id = p_receipt_id
             and old_item.product_id = p.id
         )
       )
  ) then
    raise exception 'المنتج الجديد غير موجود أو غير نشط';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) e
    left join public.product_variants v
      on v.id = nullif(e ->> 'variant_id', '')::bigint
     and v.product_id = (e ->> 'product_id')::bigint
    where nullif(e ->> 'variant_id', '') is not null
      and (
        v.id is null
        or (
          not v.is_active
          and not exists (
            select 1 from public.inventory_receipt_items old_item
            where old_item.receipt_id = p_receipt_id
              and old_item.product_id = v.product_id
              and old_item.variant_id = v.id
          )
        )
      )
  ) then
    raise exception 'أحد ألوان الفاتورة غير موجود أو غير نشط';
  end if;

  v_index := 0;
  for v_item in
    select value from jsonb_array_elements(p_items) with ordinality as lines(value, position)
    order by position
  loop
    v_index := v_index + 1;
    v_product_id := (v_item ->> 'product_id')::bigint;
    v_variant_id := nullif(v_item ->> 'variant_id', '')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_unit_cost_usd := (v_item ->> 'unit_cost_usd')::numeric(20, 2);
    v_unit_cost_lyd := round(v_unit_cost_usd * v_rate)::bigint;
    v_goods_line_usd := v_quantity * v_unit_cost_usd;
    v_goods_line_lyd := v_quantity::bigint * v_unit_cost_lyd;

    if v_index = v_line_count then
      v_extra_line_usd := p_shipping_cost_usd + p_customs_cost_usd - v_allocated_usd;
      v_extra_line_lyd := v_shipping_lyd + v_customs_lyd - v_allocated_lyd;
    else
      v_extra_line_usd := trunc((p_shipping_cost_usd + p_customs_cost_usd) * v_quantity / v_total_quantity, 2);
      v_allocated_usd := v_allocated_usd + v_extra_line_usd;
      v_extra_line_lyd := floor((v_shipping_lyd + v_customs_lyd)::numeric * v_quantity / v_total_quantity)::bigint;
      v_allocated_lyd := v_allocated_lyd + v_extra_line_lyd;
    end if;
    v_landed_line_usd := v_goods_line_usd + v_extra_line_usd;
    v_landed_line_lyd := v_goods_line_lyd + v_extra_line_lyd;
    select name into v_product_name from public.products where id = v_product_id;

    v_calculated_items := v_calculated_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'product_id', v_product_id,
        'variant_id', v_variant_id,
        'product_name', v_product_name,
        'quantity', v_quantity,
        'unit_cost_usd', v_unit_cost_usd,
        'unit_cost_lyd', v_unit_cost_lyd,
        'landed_cost_usd', v_landed_line_usd,
        'landed_cost_lyd', v_landed_line_lyd
      )
    );
  end loop;

  v_edit_ref := 'receipt-edit:' || p_receipt_id::text;
  perform pg_catalog.set_config('app.inventory_source', 'stock_adjustment', true);
  perform pg_catalog.set_config('app.inventory_ref', v_edit_ref, true);
  perform pg_catalog.set_config('app.inventory_effective_on', p_received_on::text, true);
  perform pg_catalog.set_config('app.inventory_value_delta_lyd', '0', true);

  for v_delta in
    select
      affected.product_id,
      affected.variant_id,
      sum(affected.new_quantity - affected.old_quantity)::integer as quantity_delta
    from (
      select
        (e ->> 'product_id')::bigint as product_id,
        nullif(e ->> 'variant_id', '')::bigint as variant_id,
        (e ->> 'quantity')::integer as new_quantity,
        0::integer as old_quantity
      from jsonb_array_elements(p_items) e
      union all
      select product_id, variant_id, 0::integer, quantity
      from public.inventory_receipt_items
      where receipt_id = p_receipt_id
    ) affected
    group by affected.product_id, affected.variant_id
  loop
    if v_delta.quantity_delta = 0 then continue; end if;
    if v_delta.variant_id is null then
      select unassigned_stock into v_current_stock
      from public.products
      where id = v_delta.product_id;
      if v_current_stock + v_delta.quantity_delta < 0 then
        raise exception 'التعديل سيجعل المخزون العام للمنتج سالباً';
      end if;
      update public.products
      set unassigned_stock = unassigned_stock + v_delta.quantity_delta
      where id = v_delta.product_id;
    else
      select stock, is_active into v_current_stock, v_variant_active
      from public.product_variants
      where id = v_delta.variant_id and product_id = v_delta.product_id
      for update;
      if not found or (not v_variant_active and v_delta.quantity_delta > 0) then
        raise exception 'اللون المحدد غير متاح لتعديل المخزون';
      end if;
      if v_current_stock + v_delta.quantity_delta < 0 then
        raise exception 'التعديل سيجعل مخزون اللون سالباً';
      end if;
      update public.product_variants
      set stock = stock + v_delta.quantity_delta
      where id = v_delta.variant_id and product_id = v_delta.product_id;
    end if;
  end loop;

  update public.inventory_receipts
  set supplier_id = p_supplier_id,
      invoice_ref = nullif(trim(p_invoice_ref), ''),
      received_on = p_received_on,
      goods_cost_lyd = v_goods_lyd,
      shipping_cost_lyd = v_shipping_lyd,
      customs_cost_lyd = v_customs_lyd,
      total_cost_lyd = v_total_lyd,
      notes = nullif(trim(p_notes), ''),
      goods_cost_usd = v_goods_usd,
      shipping_cost_usd = p_shipping_cost_usd,
      customs_cost_usd = p_customs_cost_usd,
      total_cost_usd = v_total_usd
  where id = p_receipt_id;

  delete from public.inventory_receipt_items where receipt_id = p_receipt_id;
  insert into public.inventory_receipt_items (
    receipt_id, product_id, variant_id, product_name, quantity, quantity_unit,
    unit_cost_lyd, landed_cost_lyd, unit_cost_usd, landed_cost_usd
  )
  select
    p_receipt_id,
    (e ->> 'product_id')::bigint,
    nullif(e ->> 'variant_id', '')::bigint,
    e ->> 'product_name',
    (e ->> 'quantity')::integer,
    'piece',
    (e ->> 'unit_cost_lyd')::bigint,
    (e ->> 'landed_cost_lyd')::bigint,
    (e ->> 'unit_cost_usd')::numeric,
    (e ->> 'landed_cost_usd')::numeric
  from jsonb_array_elements(v_calculated_items) e;

  delete from public.inventory_movements
  where source_ref = v_edit_ref
     or (source_ref = p_receipt_id::text and source_type = 'purchase');

  insert into public.inventory_movements (
    product_id, effective_on, quantity_delta, value_delta_lyd, source_type, source_ref, unit_cost_lyd
  )
  select
    (e ->> 'product_id')::bigint,
    p_received_on,
    (e ->> 'quantity')::integer,
    (e ->> 'landed_cost_lyd')::bigint,
    'purchase',
    p_receipt_id::text,
    (e ->> 'unit_cost_lyd')::bigint
  from jsonb_array_elements(v_calculated_items) e;

  for v_product_id in select unnest(v_product_ids)
  loop
    select p.stock, coalesce(sum(m.value_delta_lyd), 0)
      into v_stock, v_value_lyd
    from public.products p
    left join public.inventory_movements m on m.product_id = p.id
    where p.id = v_product_id
    group by p.stock;
    if v_stock > 0 then
      insert into public.product_costs (product_id, cost_usd, updated_at)
      values (v_product_id, round(greatest(v_value_lyd, 0) / v_stock / v_current_rate, 2), now())
      on conflict (product_id) do update
      set cost_usd = excluded.cost_usd, updated_at = now();
    end if;
  end loop;

  perform pg_catalog.set_config('app.inventory_source', '', true);
  perform pg_catalog.set_config('app.inventory_ref', '', true);
  perform pg_catalog.set_config('app.inventory_effective_on', '', true);
  perform pg_catalog.set_config('app.inventory_value_delta_lyd', '', true);
end;
$$;

revoke all on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb) from public, anon;
grant execute on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
