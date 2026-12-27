alter table public.inventory_receipts
  add column goods_cost_usd numeric(20, 2) check (goods_cost_usd is null or goods_cost_usd >= 0),
  add column shipping_cost_usd numeric(20, 2) check (shipping_cost_usd is null or shipping_cost_usd >= 0),
  add column customs_cost_usd numeric(20, 2) check (customs_cost_usd is null or customs_cost_usd >= 0),
  add column total_cost_usd numeric(20, 2) check (total_cost_usd is null or total_cost_usd >= 0),
  add column exchange_rate numeric(10, 4) check (exchange_rate is null or exchange_rate > 0);

alter table public.inventory_receipt_items
  add column unit_cost_usd numeric(20, 2) check (unit_cost_usd is null or unit_cost_usd >= 0),
  add column landed_cost_usd numeric(20, 2) check (landed_cost_usd is null or landed_cost_usd >= 0);

create or replace function public.receive_inventory_shipment_usd(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt_id uuid;
  v_goods_total_usd numeric(20, 2);
  v_goods_total_lyd bigint;
  v_extra_total_usd numeric(20, 2);
  v_extra_total_lyd bigint;
  v_allocated_usd numeric(20, 2) := 0;
  v_allocated_lyd bigint := 0;
  v_count integer;
  v_index integer := 0;
  v_item jsonb;
  v_product record;
  v_product_id bigint;
  v_rate numeric;
  v_quantity integer;
  v_unit_cost_usd numeric(20, 2);
  v_unit_cost_lyd bigint;
  v_line_goods_usd numeric(20, 2);
  v_line_goods_lyd bigint;
  v_line_extra_usd numeric(20, 2);
  v_line_extra_lyd bigint;
  v_landed_usd numeric(20, 2);
  v_landed_lyd bigint;
  v_old_unit_cost bigint;
  v_average_cost bigint;
  v_new_name text;
  v_category_id bigint;
  v_price_usd numeric(10, 2);
  v_sku text;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضف صنفاً واحداً على الأقل إلى الشحنة';
  end if;
  if p_shipping_cost_usd is null or p_customs_cost_usd is null
     or p_shipping_cost_usd < 0 or p_customs_cost_usd < 0 then
    raise exception 'تكاليف الشحن والجمارك لا تقل عن صفر';
  end if;
  if char_length(coalesce(p_invoice_ref, '')) > 120 or char_length(coalesce(p_notes, '')) > 1000 then
    raise exception 'بيانات الفاتورة أو الملاحظات أطول من المسموح';
  end if;
  if not exists (select 1 from public.accounting_suppliers where id = p_supplier_id and is_active) then
    raise exception 'المورد غير موجود أو غير نشط';
  end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce((v_item ->> 'quantity')::integer, 0) <= 0
       or coalesce((v_item ->> 'quantity')::integer, 0) > 1000000
       or coalesce((v_item ->> 'unit_cost_usd')::numeric, -1) < 0 then
      raise exception 'بيانات كمية أو تكلفة أحد الأصناف غير صحيحة';
    end if;
    if nullif(v_item ->> 'product_id', '') is not null then
      if (v_item ->> 'product_id')::bigint <= 0 or jsonb_typeof(v_item -> 'new_product') = 'object' then
        raise exception 'حدد منتجاً موجوداً أو بيانات منتج جديد فقط';
      end if;
    else
      if coalesce(jsonb_typeof(v_item -> 'new_product'), '') <> 'object' then
        raise exception 'أدخل بيانات المنتج الجديد';
      end if;
      v_new_name := trim(coalesce(v_item -> 'new_product' ->> 'name', ''));
      v_category_id := coalesce((v_item -> 'new_product' ->> 'category_id')::bigint, 0);
      v_price_usd := coalesce((v_item -> 'new_product' ->> 'price_usd')::numeric, 0);
      v_sku := nullif(trim(v_item -> 'new_product' ->> 'sku'), '');
      if char_length(v_new_name) not between 3 and 200
         or v_category_id <= 0 or v_price_usd <= 0 or v_price_usd > 1000000
         or (v_sku is not null and char_length(v_sku) > 60) then
        raise exception 'أدخل اسم المنتج وفئته وسعر بيعه بالدولار بشكل صحيح';
      end if;
      if not exists (select 1 from public.categories where id = v_category_id and is_active) then
        raise exception 'فئة المنتج الجديد غير موجودة أو غير نشطة';
      end if;
    end if;
  end loop;
  if (
    select count(*) filter (where nullif(e ->> 'product_id', '') is not null)
    from jsonb_array_elements(p_items) e
  ) <> (
    select count(distinct (e ->> 'product_id')::bigint)
    from jsonb_array_elements(p_items) e
    where nullif(e ->> 'product_id', '') is not null
  ) then
    raise exception 'لا تكرر المنتج نفسه في الشحنة';
  end if;

  select
    coalesce(sum((e ->> 'quantity')::numeric * (e ->> 'unit_cost_usd')::numeric), 0)::numeric(20, 2),
    coalesce(sum((e ->> 'quantity')::bigint * round((e ->> 'unit_cost_usd')::numeric * v_rate)), 0)::bigint
  into v_goods_total_usd, v_goods_total_lyd
  from jsonb_array_elements(p_items) e;
  v_extra_total_usd := p_shipping_cost_usd + p_customs_cost_usd;
  if v_goods_total_usd + v_extra_total_usd > 1000000000000 then
    raise exception 'إجمالي الشحنة أكبر من الحد المسموح';
  end if;
  if v_goods_total_lyd
     + round(p_shipping_cost_usd * v_rate)::bigint
     + round(p_customs_cost_usd * v_rate)::bigint > 9007199254740991 then
    raise exception 'القيمة بالدينار أكبر من الحد الآمن للتسجيل';
  end if;
  v_extra_total_lyd := round(p_shipping_cost_usd * v_rate)::bigint
    + round(p_customs_cost_usd * v_rate)::bigint;

  insert into public.inventory_receipts (
    supplier_id, invoice_ref, received_on, goods_cost_lyd, shipping_cost_lyd, customs_cost_lyd,
    total_cost_lyd, notes, created_by, goods_cost_usd, shipping_cost_usd, customs_cost_usd,
    total_cost_usd, exchange_rate
  ) values (
    p_supplier_id,
    nullif(trim(p_invoice_ref), ''),
    p_received_on,
    v_goods_total_lyd,
    round(p_shipping_cost_usd * v_rate)::bigint,
    round(p_customs_cost_usd * v_rate)::bigint,
    v_goods_total_lyd + round(p_shipping_cost_usd * v_rate)::bigint + round(p_customs_cost_usd * v_rate)::bigint,
    nullif(trim(p_notes), ''),
    auth.uid(),
    v_goods_total_usd,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    v_goods_total_usd + v_extra_total_usd,
    v_rate
  ) returning id into v_receipt_id;

  perform set_config('app.inventory_source', 'purchase', true);
  perform set_config('app.inventory_ref', v_receipt_id::text, true);
  perform set_config('app.inventory_effective_on', p_received_on::text, true);
  select count(*)::integer into v_count from jsonb_array_elements(p_items);

  for v_item in
    select value from jsonb_array_elements(p_items) with ordinality as x(value, ordinality)
    order by ordinality
  loop
    v_index := v_index + 1;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_unit_cost_usd := (v_item ->> 'unit_cost_usd')::numeric(20, 2);
    v_unit_cost_lyd := round(v_unit_cost_usd * v_rate)::bigint;
    v_line_goods_usd := v_quantity * v_unit_cost_usd;
    v_line_goods_lyd := v_quantity::bigint * v_unit_cost_lyd;

    if nullif(v_item ->> 'product_id', '') is not null then
      v_product_id := (v_item ->> 'product_id')::bigint;
      select p.id, p.name, p.stock, pc.cost_usd
        into v_product
      from public.products p
      left join public.product_costs pc on pc.product_id = p.id
      where p.id = v_product_id
      for update of p;
      if not found then raise exception 'المنتج رقم % غير موجود', v_product_id; end if;
    else
      v_new_name := trim(v_item -> 'new_product' ->> 'name');
      v_category_id := (v_item -> 'new_product' ->> 'category_id')::bigint;
      v_price_usd := (v_item -> 'new_product' ->> 'price_usd')::numeric(10, 2);
      v_sku := nullif(trim(v_item -> 'new_product' ->> 'sku'), '');
      insert into public.products (
        category_id, name, slug, sku, price_usd, discount_percent, stock,
        warranty_months, is_featured, is_active
      ) values (
        v_category_id,
        v_new_name,
        'shipment-' || replace(gen_random_uuid()::text, '-', ''),
        v_sku,
        v_price_usd,
        0,
        0,
        0,
        false,
        true
      ) returning id into v_product_id;
      select p.id, p.name, p.stock, pc.cost_usd
        into v_product
      from public.products p
      left join public.product_costs pc on pc.product_id = p.id
      where p.id = v_product_id
      for update of p;
    end if;

    if v_index = v_count then
      v_line_extra_usd := v_extra_total_usd - v_allocated_usd;
      v_line_extra_lyd := v_extra_total_lyd - v_allocated_lyd;
    elsif v_goods_total_usd > 0 then
      v_line_extra_usd := trunc(v_extra_total_usd * v_line_goods_usd / v_goods_total_usd, 2);
      v_allocated_usd := v_allocated_usd + v_line_extra_usd;
      if v_goods_total_lyd > 0 then
        v_line_extra_lyd := floor(v_extra_total_lyd::numeric * v_line_goods_lyd / v_goods_total_lyd)::bigint;
      else
        v_line_extra_lyd := floor(v_extra_total_lyd::numeric * v_quantity / (
          select sum((e ->> 'quantity')::integer) from jsonb_array_elements(p_items) e
        ))::bigint;
      end if;
      v_allocated_lyd := v_allocated_lyd + v_line_extra_lyd;
    else
      v_line_extra_usd := trunc(v_extra_total_usd * v_quantity / (
        select sum((e ->> 'quantity')::integer) from jsonb_array_elements(p_items) e
      ), 2);
      v_allocated_usd := v_allocated_usd + v_line_extra_usd;
      v_line_extra_lyd := floor(v_extra_total_lyd::numeric * v_quantity / (
        select sum((e ->> 'quantity')::integer) from jsonb_array_elements(p_items) e
      ))::bigint;
      v_allocated_lyd := v_allocated_lyd + v_line_extra_lyd;
    end if;
    v_landed_usd := v_line_goods_usd + v_line_extra_usd;
    v_landed_lyd := v_line_goods_lyd + v_line_extra_lyd;

    insert into public.inventory_receipt_items (
      receipt_id, product_id, product_name, quantity, unit_cost_lyd, landed_cost_lyd,
      unit_cost_usd, landed_cost_usd
    ) values (
      v_receipt_id, v_product_id, v_product.name, v_quantity, v_unit_cost_lyd, v_landed_lyd,
      v_unit_cost_usd, v_landed_usd
    );

    v_old_unit_cost := case
      when v_product.cost_usd is null then v_unit_cost_lyd
      else round(v_product.cost_usd * v_rate)::bigint
    end;
    v_average_cost := round(
      (v_product.stock::numeric * v_old_unit_cost + v_landed_lyd) / (v_product.stock + v_quantity)
    )::bigint;
    insert into public.product_costs (product_id, cost_usd, updated_at)
    values (v_product_id, round(v_average_cost / v_rate, 2), now())
    on conflict (product_id) do update set cost_usd = excluded.cost_usd, updated_at = now();

    perform set_config('app.inventory_value_delta_lyd', v_landed_lyd::text, true);
    update public.products set stock = stock + v_quantity where id = v_product_id;
  end loop;
  perform set_config('app.inventory_value_delta_lyd', '', true);
  return v_receipt_id;
end;
$$;

revoke execute on function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb) from public, anon;
grant execute on function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
