alter table public.inventory_receipts
  add column supplier_invoice_currency text not null default 'USD'
    check (supplier_invoice_currency in ('USD', 'CNY')),
  add column supplier_invoice_fx_rate_cny_per_usd numeric(20, 8) not null default 1
    check (supplier_invoice_fx_rate_cny_per_usd > 0),
  add column supplier_invoice_total_original numeric(20, 2) not null default 0
    check (supplier_invoice_total_original >= 0);

alter table public.inventory_receipt_items
  add column supplier_unit_cost_original numeric(20, 2) not null default 0
    check (supplier_unit_cost_original >= 0);

update public.inventory_receipts
set supplier_invoice_total_original = coalesce(
  goods_cost_usd,
  round(goods_cost_lyd::numeric / nullif(exchange_rate, 0), 2),
  0
);

update public.inventory_receipt_items
set supplier_unit_cost_original = coalesce(
  unit_cost_usd,
  round(unit_cost_lyd::numeric / nullif((
    select r.exchange_rate from public.inventory_receipts r where r.id = inventory_receipt_items.receipt_id
  ), 0), 2),
  0
);

create or replace function public.prevent_in_transit_receipt_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'in_transit' and new.status = 'in_transit' then
    if current_setting('app.allow_supplier_invoice_metadata_update', true) = 'on'
       and (to_jsonb(new) - 'supplier_invoice_currency' - 'supplier_invoice_fx_rate_cny_per_usd' - 'supplier_invoice_total_original')
         is not distinct from
           (to_jsonb(old) - 'supplier_invoice_currency' - 'supplier_invoice_fx_rate_cny_per_usd' - 'supplier_invoice_total_original') then
      return new;
    end if;
    raise exception 'لا يمكن تعديل فاتورة شحنة في الطريق؛ أكّد وصولها أولاً';
  end if;
  return new;
end;
$$;

comment on column public.inventory_receipts.supplier_invoice_currency is
  'Original currency used on the supplier invoice for goods only; shipping/customs remain USD.';
comment on column public.inventory_receipts.supplier_invoice_fx_rate_cny_per_usd is
  'For CNY invoices, the shipment-specific number of CNY per 1 USD; USD invoices use 1.';
comment on column public.inventory_receipts.supplier_invoice_total_original is
  'Original goods invoice total in supplier_invoice_currency, excluding shipping and customs.';
comment on column public.inventory_receipt_items.supplier_unit_cost_original is
  'Original supplier invoice unit cost in the parent receipt invoice currency.';

create or replace function public.create_pending_inventory_shipment_with_invoice_currency(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_expected_arrival_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb,
  p_idempotency_key uuid,
  p_invoice_currency text,
  p_invoice_exchange_rate numeric,
  p_invoice_total_original numeric
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_result jsonb;
  v_receipt_id uuid;
  v_calculated_original numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_invoice_currency is null or p_invoice_currency not in ('USD', 'CNY') then
    raise exception 'عملة فاتورة المورد غير مدعومة';
  end if;
  if p_invoice_exchange_rate is null or p_invoice_exchange_rate <= 0 or p_invoice_exchange_rate > 1000000 then
    raise exception 'سعر صرف فاتورة المورد غير صحيح';
  end if;
  if p_invoice_currency = 'USD' and p_invoice_exchange_rate <> 1 then
    raise exception 'سعر الدولار لفاتورة USD يجب أن يساوي 1';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'أضف من صنف إلى 100 صنف للشحنة';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    where coalesce((item ->> 'quantity')::integer, 0) <= 0
       or coalesce((item ->> 'unit_cost_invoice')::numeric, -1) < 0
  ) then
    raise exception 'تكلفة الصنف بعملة الفاتورة غير صحيحة';
  end if;

  select round(coalesce(sum(
    (item ->> 'quantity')::numeric * (item ->> 'unit_cost_invoice')::numeric
  ), 0), 2)
  into v_calculated_original
  from jsonb_array_elements(p_items) item;
  if p_invoice_total_original is null
     or p_invoice_total_original < 0
     or p_invoice_total_original > 1000000000000
     or round(p_invoice_total_original, 2) is distinct from v_calculated_original then
    raise exception 'إجمالي فاتورة المورد لا يطابق أصناف الشحنة';
  end if;

  select coalesce(
    jsonb_agg(
      line.value || jsonb_build_object(
        'invoice_currency', p_invoice_currency,
        'invoice_exchange_rate_cny_per_usd', p_invoice_exchange_rate,
        'unit_cost_usd', case
          when p_invoice_currency = 'CNY'
            then round((line.value ->> 'unit_cost_invoice')::numeric / p_invoice_exchange_rate, 2)
          else (line.value ->> 'unit_cost_invoice')::numeric
        end
      )
      order by line.ordinality
    ),
    '[]'::jsonb
  )
  into v_items
  from jsonb_array_elements(p_items) with ordinality as line(value, ordinality);

  v_result := public.create_pending_inventory_shipment_usd(
    p_supplier_id,
    p_invoice_ref,
    p_expected_arrival_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    v_items,
    p_idempotency_key
  );
  v_receipt_id := nullif(v_result ->> 'receipt_id', '')::uuid;
  if v_receipt_id is null then raise exception 'تعذر حفظ عملة فاتورة المورد'; end if;

  perform pg_catalog.set_config('app.allow_supplier_invoice_metadata_update', 'on', true);
  update public.inventory_receipts
  set supplier_invoice_currency = p_invoice_currency,
      supplier_invoice_fx_rate_cny_per_usd = p_invoice_exchange_rate,
      supplier_invoice_total_original = v_calculated_original
  where id = v_receipt_id;
  perform pg_catalog.set_config('app.allow_supplier_invoice_metadata_update', '', true);
  return v_result;
end;
$$;

create or replace function public.receive_pending_inventory_shipment_with_invoice_currency(
  p_receipt_id uuid,
  p_received_on date
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt public.inventory_receipts%rowtype;
  v_result jsonb;
  v_item_count integer;
  v_pending_count integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'فاتورة الشحنة غير موجودة'; end if;

  v_result := public.receive_pending_inventory_shipment(p_receipt_id, p_received_on);
  if v_receipt.status <> 'in_transit' then return v_result; end if;

  select count(*) into v_item_count
  from public.inventory_receipt_items
  where receipt_id = p_receipt_id;
  select count(*) into v_pending_count
  from jsonb_array_elements(v_receipt.pending_items);
  if v_item_count <> v_pending_count then
    raise exception 'تعذر مطابقة أسعار الفاتورة الأصلية مع أصناف الوصول';
  end if;

  with pending_lines as (
    select
      line.value,
      row_number() over (order by line.ordinality) as row_number
    from jsonb_array_elements(v_receipt.pending_items) with ordinality as line(value, ordinality)
  ),
  received_lines as (
    select
      item.id,
      row_number() over (order by item.id) as row_number
    from public.inventory_receipt_items item
    where item.receipt_id = p_receipt_id
  )
  update public.inventory_receipt_items item
  set supplier_unit_cost_original = coalesce(
    (pending_lines.value ->> 'unit_cost_invoice')::numeric,
    (pending_lines.value ->> 'unit_cost_usd')::numeric,
    0
  )
  from received_lines
  join pending_lines using (row_number)
  where item.id = received_lines.id;

  return v_result;
end;
$$;

create or replace function public.edit_inventory_receipt_with_invoice_currency(
  p_receipt_id uuid,
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb,
  p_invoice_currency text,
  p_invoice_exchange_rate numeric,
  p_invoice_total_original numeric
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_calculated_original numeric(20, 2);
  v_item_count integer;
begin
  if p_invoice_currency is null or p_invoice_currency not in ('USD', 'CNY') then
    raise exception 'عملة فاتورة المورد غير مدعومة';
  end if;
  if p_invoice_exchange_rate is null or p_invoice_exchange_rate <= 0 or p_invoice_exchange_rate > 1000000 then
    raise exception 'سعر صرف فاتورة المورد غير صحيح';
  end if;
  if p_invoice_currency = 'USD' and p_invoice_exchange_rate <> 1 then
    raise exception 'سعر الدولار لفاتورة USD يجب أن يساوي 1';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'بيانات أصناف الفاتورة غير صحيحة';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    where coalesce((item ->> 'unit_cost_invoice')::numeric, -1) < 0
  ) then
    raise exception 'تكلفة الصنف بعملة الفاتورة غير صحيحة';
  end if;

  select round(coalesce(sum(
    (item ->> 'quantity')::numeric * (item ->> 'unit_cost_invoice')::numeric
  ), 0), 2)
  into v_calculated_original
  from jsonb_array_elements(p_items) item;
  if p_invoice_total_original is null
     or p_invoice_total_original < 0
     or p_invoice_total_original > 1000000000000
     or round(p_invoice_total_original, 2) is distinct from v_calculated_original then
    raise exception 'إجمالي فاتورة المورد لا يطابق أصناف الشحنة';
  end if;

  select coalesce(
    jsonb_agg(
      line.value || jsonb_build_object(
        'unit_cost_usd', case
          when p_invoice_currency = 'CNY'
            then round((line.value ->> 'unit_cost_invoice')::numeric / p_invoice_exchange_rate, 2)
          else (line.value ->> 'unit_cost_invoice')::numeric
        end
      )
      order by line.ordinality
    ),
    '[]'::jsonb
  )
  into v_items
  from jsonb_array_elements(p_items) with ordinality as line(value, ordinality);

  perform public.edit_inventory_receipt(
    p_receipt_id,
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    v_items
  );

  select count(*) into v_item_count
  from public.inventory_receipt_items
  where receipt_id = p_receipt_id;
  if v_item_count <> jsonb_array_length(p_items) then
    raise exception 'تعذر مطابقة أسعار الفاتورة الأصلية مع الأصناف';
  end if;

  with input_lines as (
    select line.value, row_number() over (order by line.ordinality) as row_number
  from jsonb_array_elements(v_items) with ordinality as line(value, ordinality)
  ),
  receipt_lines as (
    select item.id, row_number() over (order by item.id) as row_number
    from public.inventory_receipt_items item
    where item.receipt_id = p_receipt_id
  )
  update public.inventory_receipt_items item
  set supplier_unit_cost_original = (input_lines.value ->> 'unit_cost_invoice')::numeric
  from receipt_lines
  join input_lines using (row_number)
  where item.id = receipt_lines.id;

  update public.inventory_receipts
  set supplier_invoice_currency = p_invoice_currency,
      supplier_invoice_fx_rate_cny_per_usd = p_invoice_exchange_rate,
      supplier_invoice_total_original = v_calculated_original
  where id = p_receipt_id;
end;
$$;

revoke all on function public.create_pending_inventory_shipment_with_invoice_currency(bigint, text, date, numeric, numeric, text, jsonb, uuid, text, numeric, numeric)
  from public, anon, service_role;
grant execute on function public.create_pending_inventory_shipment_with_invoice_currency(bigint, text, date, numeric, numeric, text, jsonb, uuid, text, numeric, numeric)
  to authenticated;

revoke all on function public.receive_pending_inventory_shipment_with_invoice_currency(uuid, date)
  from public, anon, service_role;
grant execute on function public.receive_pending_inventory_shipment_with_invoice_currency(uuid, date)
  to authenticated;

revoke all on function public.edit_inventory_receipt_with_invoice_currency(uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric)
  from public, anon, service_role;
grant execute on function public.edit_inventory_receipt_with_invoice_currency(uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric)
  to authenticated;

notify pgrst, 'reload schema';
