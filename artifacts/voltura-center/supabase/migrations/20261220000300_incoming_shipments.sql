alter table public.inventory_receipts
  add column status text not null default 'received'
    check (status in ('in_transit', 'received')),
  add column invoice_on date not null default current_date,
  add column expected_arrival_on date,
  add column arrived_on date,
  add column pending_items jsonb,
  add column draft_idempotency_key uuid,
  add column arrival_idempotency_key uuid,
  add column draft_request_payload jsonb;

update public.inventory_receipts
set invoice_on = received_on,
    arrived_on = received_on
where status = 'received';

create or replace function public.set_inventory_receipt_arrival_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'received' then
    if tg_op = 'INSERT' then
      new.arrived_on := new.received_on;
    elsif new.received_on is distinct from old.received_on or new.arrived_on is null then
      new.arrived_on := new.received_on;
    end if;
  elsif new.status = 'in_transit' then
    new.arrived_on := null;
  end if;
  return new;
end;
$$;

create trigger inventory_receipts_arrival_date
  before insert or update of status, received_on, arrived_on
  on public.inventory_receipts
  for each row execute function public.set_inventory_receipt_arrival_date();

create or replace function public.prevent_in_transit_receipt_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'in_transit' and new.status = 'in_transit' then
    raise exception 'لا يمكن تعديل فاتورة شحنة في الطريق؛ أكّد وصولها أولاً';
  end if;
  return new;
end;
$$;

create trigger inventory_receipts_lock_in_transit
  before update on public.inventory_receipts
  for each row execute function public.prevent_in_transit_receipt_rewrite();

create unique index inventory_receipts_draft_idempotency_unique
  on public.inventory_receipts (draft_idempotency_key)
  where draft_idempotency_key is not null;

create index inventory_receipts_in_transit_idx
  on public.inventory_receipts (expected_arrival_on, created_at desc)
  where status = 'in_transit';

alter table public.inventory_receipts
  add constraint inventory_receipts_pending_items_check
  check (
    (status = 'in_transit' and jsonb_typeof(pending_items) = 'array')
    or (status = 'received' and pending_items is null)
  ),
  add constraint inventory_receipts_arrival_state_check
  check (
    (status = 'in_transit' and arrived_on is null)
    or (status = 'received' and arrived_on is not null)
  );

create or replace function public.create_pending_inventory_shipment_usd(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_expected_arrival_on date,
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
  v_rate numeric;
  v_goods_usd numeric(20, 2);
  v_shipping_usd numeric(20, 2);
  v_customs_usd numeric(20, 2);
  v_total_usd numeric(20, 2);
  v_goods_lyd bigint;
  v_shipping_lyd bigint;
  v_customs_lyd bigint;
  v_today date := (clock_timestamp() at time zone 'Africa/Tripoli')::date;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_idempotency_key is null then raise exception 'معرّف الشحنة مطلوب'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'أضف من صنف إلى 100 صنف للشحنة';
  end if;
  if p_shipping_cost_usd is null or p_shipping_cost_usd < 0 or p_shipping_cost_usd > 1000000000000
     or p_customs_cost_usd is null or p_customs_cost_usd < 0 or p_customs_cost_usd > 1000000000000 then
    raise exception 'تكاليف الشحن والجمارك غير صحيحة';
  end if;
  if not exists (
    select 1 from public.accounting_suppliers
    where id = p_supplier_id and is_active
  ) then
    raise exception 'المورد غير موجود أو غير نشط';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_idempotency_key::text, 0)
  );

  v_payload := pg_catalog.jsonb_build_object(
    'supplier_id', p_supplier_id,
    'invoice_ref', coalesce(p_invoice_ref, ''),
    'expected_arrival_on', p_expected_arrival_on,
    'shipping_cost_usd', p_shipping_cost_usd,
    'customs_cost_usd', p_customs_cost_usd,
    'notes', coalesce(p_notes, ''),
    'items', p_items
  );

  select id, draft_request_payload
    into v_receipt_id, v_existing_payload
  from public.inventory_receipts
  where draft_idempotency_key = p_idempotency_key;
  if found then
    if v_existing_payload is distinct from v_payload then
      raise exception 'معرّف الشحنة مستخدم لبيانات مختلفة؛ حدّث الصفحة قبل إعادة المحاولة';
    end if;
    return pg_catalog.jsonb_build_object(
      'receipt_id', v_receipt_id,
      'already_processed', true
    );
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    where coalesce((item ->> 'quantity')::integer, 0) <= 0
       or coalesce((item ->> 'unit_cost_usd')::numeric, -1) < 0
       or (
         nullif(item ->> 'product_id', '') is null
         and coalesce(jsonb_typeof(item -> 'new_product'), '') <> 'object'
       )
       or (
         nullif(item ->> 'product_id', '') is not null
         and jsonb_typeof(item -> 'new_product') = 'object'
       )
  ) then
    raise exception 'تحقق من المنتج والكمية وتكلفة أصناف الشحنة';
  end if;

  select coalesce(sum((item ->> 'quantity')::numeric * (item ->> 'unit_cost_usd')::numeric), 0)
    into v_goods_usd
  from jsonb_array_elements(p_items) item;
  v_shipping_usd := round(p_shipping_cost_usd, 2);
  v_customs_usd := round(p_customs_cost_usd, 2);
  v_total_usd := round(v_goods_usd + v_shipping_usd + v_customs_usd, 2);
  if v_total_usd > 1000000000000 then raise exception 'إجمالي الشحنة أكبر من الحد المسموح'; end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  v_goods_usd := round(v_goods_usd, 2);
  v_goods_lyd := round(v_goods_usd * v_rate)::bigint;
  v_shipping_lyd := round(v_shipping_usd * v_rate)::bigint;
  v_customs_lyd := round(v_customs_usd * v_rate)::bigint;

  insert into public.inventory_receipts (
    supplier_id,
    invoice_ref,
    received_on,
    goods_cost_lyd,
    shipping_cost_lyd,
    customs_cost_lyd,
    total_cost_lyd,
    notes,
    created_by,
    goods_cost_usd,
    shipping_cost_usd,
    customs_cost_usd,
    total_cost_usd,
    exchange_rate,
    status,
    invoice_on,
    expected_arrival_on,
    arrived_on,
    pending_items,
    draft_idempotency_key,
    arrival_idempotency_key,
    draft_request_payload
  ) values (
    p_supplier_id,
    nullif(trim(coalesce(p_invoice_ref, '')), ''),
    v_today,
    v_goods_lyd,
    v_shipping_lyd,
    v_customs_lyd,
    v_goods_lyd + v_shipping_lyd + v_customs_lyd,
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid(),
    v_goods_usd,
    v_shipping_usd,
    v_customs_usd,
    v_total_usd,
    v_rate,
    'in_transit',
    v_today,
    p_expected_arrival_on,
    null,
    p_items,
    p_idempotency_key,
    pg_catalog.gen_random_uuid(),
    v_payload
  )
  returning id into v_receipt_id;

  return pg_catalog.jsonb_build_object(
    'receipt_id', v_receipt_id,
    'already_processed', false
  );
end;
$$;

create or replace function public.receive_pending_inventory_shipment(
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
  v_pending public.inventory_receipts%rowtype;
  v_temporary_receipt_id uuid;
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_received_on is null then raise exception 'أدخل تاريخ الوصول الفعلي'; end if;

  select * into v_pending
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'فاتورة الشحنة غير موجودة'; end if;
  if v_pending.status = 'received' then
    return pg_catalog.jsonb_build_object(
      'receipt_id', p_receipt_id,
      'already_processed', true
    );
  end if;
  if v_pending.status <> 'in_transit' or v_pending.pending_items is null then
    raise exception 'هذه الشحنة ليست في الطريق';
  end if;

  v_result := public.receive_inventory_shipment_usd_idempotent(
    v_pending.supplier_id,
    coalesce(v_pending.invoice_ref, ''),
    p_received_on,
    coalesce(v_pending.shipping_cost_usd, 0),
    coalesce(v_pending.customs_cost_usd, 0),
    coalesce(v_pending.notes, ''),
    v_pending.pending_items,
    v_pending.arrival_idempotency_key
  );
  v_temporary_receipt_id := nullif(v_result ->> 'receipt_id', '')::uuid;
  if v_temporary_receipt_id is null then
    raise exception 'تعذر إنشاء سجل وصول المخزون';
  end if;

  if v_temporary_receipt_id <> p_receipt_id then
    update public.inventory_receipt_items
    set receipt_id = p_receipt_id
    where receipt_id = v_temporary_receipt_id;

    update public.inventory_movements
    set source_ref = p_receipt_id::text
    where source_type = 'purchase'
      and source_ref = v_temporary_receipt_id::text;

    update private.inventory_receipt_idempotency
    set receipt_id = p_receipt_id
    where idempotency_key = v_pending.arrival_idempotency_key;

    update public.inventory_receipts original
    set arrived_on = p_received_on,
        status = 'received',
        pending_items = null,
        goods_cost_lyd = temporary.goods_cost_lyd,
        shipping_cost_lyd = temporary.shipping_cost_lyd,
        customs_cost_lyd = temporary.customs_cost_lyd,
        total_cost_lyd = temporary.total_cost_lyd,
        goods_cost_usd = temporary.goods_cost_usd,
        shipping_cost_usd = temporary.shipping_cost_usd,
        customs_cost_usd = temporary.customs_cost_usd,
        total_cost_usd = temporary.total_cost_usd,
        exchange_rate = temporary.exchange_rate
    from public.inventory_receipts temporary
    where original.id = p_receipt_id
      and temporary.id = v_temporary_receipt_id;

    delete from public.inventory_receipts
    where id = v_temporary_receipt_id;
  else
    update public.inventory_receipts
    set arrived_on = p_received_on,
        status = 'received',
        pending_items = null
    where id = p_receipt_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'receipt_id', p_receipt_id,
    'already_processed', false
  );
end;
$$;

revoke all on function public.create_pending_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb, uuid)
  from public, anon, service_role;
grant execute on function public.create_pending_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb, uuid)
  to authenticated;

revoke all on function public.receive_pending_inventory_shipment(uuid, date)
  from public, anon, service_role;
grant execute on function public.receive_pending_inventory_shipment(uuid, date)
  to authenticated;

comment on column public.inventory_receipts.status is
  'in_transit means the supplier invoice exists but its items are not yet in physical stock.';
comment on column public.inventory_receipts.pending_items is
  'Validated shipment lines retained until arrival; no inventory receipt items or stock movement exist before arrival.';

notify pgrst, 'reload schema';
