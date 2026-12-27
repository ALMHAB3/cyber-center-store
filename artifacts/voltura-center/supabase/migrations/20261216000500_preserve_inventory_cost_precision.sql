-- Keep invoice totals in their entered USD cents and retain higher precision
-- for per-piece freight allocation and the weighted-average inventory cost.
alter table public.product_costs
  alter column cost_usd type numeric(20, 8);

alter table public.inventory_receipt_items
  alter column landed_cost_usd type numeric(30, 8);

create or replace function public.reallocate_inventory_receipt_usd_costs(p_receipt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with receipt_extras as (
    select coalesce(r.shipping_cost_usd, 0) + coalesce(r.customs_cost_usd, 0) as extras_usd
    from public.inventory_receipts r
    where r.id = p_receipt_id
  ),
  ordered_items as (
    select
      i.id,
      i.quantity,
      row_number() over (order by i.id) as line_number,
      count(*) over () as line_count,
      sum(i.quantity::numeric) over () as total_quantity
    from public.inventory_receipt_items i
    where i.receipt_id = p_receipt_id
  ),
  preliminary_shares as (
    select
      i.*,
      e.extras_usd,
      case
        when i.line_number = i.line_count then 0::numeric
        else pg_catalog.trunc(e.extras_usd * i.quantity::numeric / nullif(i.total_quantity, 0), 8)
      end as preliminary_extra
    from ordered_items i
    cross join receipt_extras e
  ),
  final_shares as (
    select
      i.id,
      case
        when i.line_number = i.line_count then
          i.extras_usd - coalesce(
            sum(i.preliminary_extra) over (
              order by i.id rows between unbounded preceding and 1 preceding
            ),
            0
          )
        else i.preliminary_extra
      end as extra_usd
    from preliminary_shares i
  )
  update public.inventory_receipt_items receipt_item
  set landed_cost_usd =
    coalesce(receipt_item.unit_cost_usd, 0)::numeric * receipt_item.quantity + cost_share.extra_usd
  from final_shares cost_share
  where receipt_item.id = cost_share.id;
end;
$$;

revoke all on function public.reallocate_inventory_receipt_usd_costs(uuid)
  from public, anon, authenticated, service_role;

-- Preserve the existing validation, stock, and audit logic, then replace the
-- rounded LYD-derived product cost with the exact USD weighted average.
alter function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb)
  rename to receive_inventory_shipment_usd_legacy;

revoke all on function public.receive_inventory_shipment_usd_legacy(bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, authenticated, service_role;

create function public.receive_inventory_shipment_usd(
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
  v_previous_costs jsonb := '{}'::jsonb;
  v_product_id bigint;
  v_stock integer;
  v_cost_usd numeric;
  v_receipt_id uuid;
  v_line record;
  v_old_stock integer;
  v_old_cost_usd numeric;
  v_new_stock integer;
  v_inventory_value_usd numeric;
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'بيانات أصناف الشحنة غير صحيحة';
  end if;

  for v_product_id in
    select distinct (item ->> 'product_id')::bigint
    from jsonb_array_elements(p_items) item
    where nullif(item ->> 'product_id', '') is not null
    order by 1
  loop
    select p.stock, pc.cost_usd
      into v_stock, v_cost_usd
    from public.products p
    left join public.product_costs pc on pc.product_id = p.id
    where p.id = v_product_id
    for update of p;
    if not found then
      raise exception 'المنتج رقم % غير موجود', v_product_id;
    end if;
    v_previous_costs := v_previous_costs || pg_catalog.jsonb_build_object(
      v_product_id::text,
      pg_catalog.jsonb_build_object('stock', v_stock, 'cost_usd', v_cost_usd)
    );
  end loop;

  v_receipt_id := public.receive_inventory_shipment_usd_legacy(
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    p_items
  );

  for v_product_id in
    select distinct i.product_id
    from public.inventory_receipt_items i
    where i.receipt_id = v_receipt_id
    order by i.product_id
  loop
    if not (v_previous_costs ? v_product_id::text) then
      v_previous_costs := v_previous_costs || pg_catalog.jsonb_build_object(
        v_product_id::text,
        pg_catalog.jsonb_build_object('stock', 0, 'cost_usd', 0)
      );
    end if;
  end loop;

  perform public.reallocate_inventory_receipt_usd_costs(v_receipt_id);

  for v_line in
    select
      i.product_id,
      coalesce(sum(i.landed_cost_usd), 0)::numeric as receipt_value_usd
    from public.inventory_receipt_items i
    where i.receipt_id = v_receipt_id
    group by i.product_id
  loop
    v_old_stock := coalesce((v_previous_costs -> v_line.product_id::text ->> 'stock')::integer, 0);
    v_old_cost_usd := coalesce((v_previous_costs -> v_line.product_id::text ->> 'cost_usd')::numeric, 0);
    select p.stock into v_new_stock
    from public.products p
    where p.id = v_line.product_id;
    if not found then
      raise exception 'تعذر تحديث تكلفة المنتج رقم %', v_line.product_id;
    end if;

    if v_new_stock > 0 then
      v_inventory_value_usd := v_old_stock::numeric * v_old_cost_usd + v_line.receipt_value_usd;
      insert into public.product_costs (product_id, cost_usd, updated_at)
      values (v_line.product_id, v_inventory_value_usd / v_new_stock, now())
      on conflict (product_id) do update
      set cost_usd = excluded.cost_usd, updated_at = now();
    end if;
  end loop;

  return v_receipt_id;
end;
$$;

revoke all on function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb)
  to authenticated;

-- Edits use the same exact USD cost basis. The legacy editor continues to
-- enforce owner access, stock locks, supplier payments, and audit records.
alter function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  rename to edit_inventory_receipt_legacy;

revoke all on function public.edit_inventory_receipt_legacy(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, authenticated, service_role;

create function public.edit_inventory_receipt(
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
  v_previous_costs jsonb := '{}'::jsonb;
  v_product_id bigint;
  v_stock integer;
  v_cost_usd numeric;
  v_receipt_value_usd numeric;
  v_costs_unchanged boolean;
  v_new_stock integer;
  v_old_stock integer;
  v_old_cost_usd numeric;
  v_old_receipt_value_usd numeric;
  v_new_receipt_value_usd numeric;
  v_inventory_value_usd numeric;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتعديل فواتير الشحن';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'بيانات أصناف الفاتورة غير صحيحة';
  end if;

  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then
    raise exception 'فاتورة الشحن غير موجودة';
  end if;

  v_costs_unchanged :=
    p_supplier_id is not distinct from v_receipt.supplier_id
    and p_received_on is not distinct from v_receipt.received_on
    and
    p_shipping_cost_usd is not distinct from v_receipt.shipping_cost_usd
    and p_customs_cost_usd is not distinct from v_receipt.customs_cost_usd
    and jsonb_array_length(p_items) = (
      select count(*) from public.inventory_receipt_items i where i.receipt_id = p_receipt_id
    )
    and not exists (
      select 1
      from jsonb_array_elements(p_items) item
      where not exists (
        select 1
        from public.inventory_receipt_items old_item
        where old_item.receipt_id = p_receipt_id
          and old_item.product_id = (item ->> 'product_id')::bigint
          and old_item.variant_id is not distinct from nullif(item ->> 'variant_id', '')::bigint
          and old_item.quantity = (item ->> 'quantity')::integer
          and old_item.unit_cost_usd is not distinct from (item ->> 'unit_cost_usd')::numeric
      )
    );

  for v_product_id in
    select affected.product_id
    from (
      select i.product_id
      from public.inventory_receipt_items i
      where i.receipt_id = p_receipt_id
      union
      select (item ->> 'product_id')::bigint
      from jsonb_array_elements(p_items) item
    ) affected
    order by affected.product_id
  loop
    select p.stock, pc.cost_usd
      into v_stock, v_cost_usd
    from public.products p
    left join public.product_costs pc on pc.product_id = p.id
    where p.id = v_product_id
    for update of p;
    if not found then
      raise exception 'المنتج رقم % غير موجود', v_product_id;
    end if;
    select coalesce(sum(i.landed_cost_usd), 0)::numeric
      into v_receipt_value_usd
    from public.inventory_receipt_items i
    where i.receipt_id = p_receipt_id and i.product_id = v_product_id;
    v_previous_costs := v_previous_costs || pg_catalog.jsonb_build_object(
      v_product_id::text,
      pg_catalog.jsonb_build_object(
        'stock', v_stock,
        'cost_usd', v_cost_usd,
        'receipt_value_usd', v_receipt_value_usd
      )
    );
  end loop;

  perform public.edit_inventory_receipt_legacy(
    p_receipt_id,
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    p_items
  );

  if v_costs_unchanged then
    return;
  end if;

  perform public.reallocate_inventory_receipt_usd_costs(p_receipt_id);

  for v_product_id in
    select affected.product_id
    from (
      select i.product_id
      from public.inventory_receipt_items i
      where i.receipt_id = p_receipt_id
      union
      select (item ->> 'product_id')::bigint
      from jsonb_array_elements(p_items) item
    ) affected
    order by affected.product_id
  loop
    v_old_stock := coalesce((v_previous_costs -> v_product_id::text ->> 'stock')::integer, 0);
    v_old_cost_usd := coalesce((v_previous_costs -> v_product_id::text ->> 'cost_usd')::numeric, 0);
    v_old_receipt_value_usd := coalesce((v_previous_costs -> v_product_id::text ->> 'receipt_value_usd')::numeric, 0);

    select p.stock into v_new_stock
    from public.products p
    where p.id = v_product_id;
    if not found then
      raise exception 'تعذر تحديث تكلفة المنتج رقم %', v_product_id;
    end if;
    select coalesce(sum(i.landed_cost_usd), 0)::numeric
      into v_new_receipt_value_usd
    from public.inventory_receipt_items i
    where i.receipt_id = p_receipt_id and i.product_id = v_product_id;

    if v_new_stock > 0 then
      v_inventory_value_usd :=
        v_old_stock::numeric * v_old_cost_usd
        - v_old_receipt_value_usd
        + v_new_receipt_value_usd;
      if v_inventory_value_usd < 0 then
        raise exception 'تعذر حساب قيمة المخزون بالدولار بدقة؛ لم يتم حفظ تعديل الفاتورة';
      end if;
      insert into public.product_costs (product_id, cost_usd, updated_at)
      values (v_product_id, v_inventory_value_usd / v_new_stock, now())
      on conflict (product_id) do update
      set cost_usd = excluded.cost_usd, updated_at = now();
    end if;
  end loop;
end;
$$;

revoke all on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, service_role;
grant execute on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  to authenticated;

comment on column public.product_costs.cost_usd is
  'Weighted-average inventory cost in USD, stored to eight decimal places without retail-price rounding.';
comment on column public.inventory_receipt_items.landed_cost_usd is
  'Exact allocated USD landed cost for this receipt line, stored to eight decimal places.';

notify pgrst, 'reload schema';
