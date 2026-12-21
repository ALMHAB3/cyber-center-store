begin;

alter table public.inventory_receipts
  add column if not exists one_time_inventory_edit_used_at timestamptz;

comment on column public.inventory_receipts.one_time_inventory_edit_used_at is
  'Set after the first successful inventory or financial edit; prevents a second correction.';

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
  v_paid_before_system bigint;
  v_inventory_change boolean;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتعديل فواتير الشحن';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'بيانات أصناف الفاتورة غير صحيحة';
  end if;

  select *
  into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;

  if not found then
    raise exception 'فاتورة الشحن غير موجودة';
  end if;
  if v_receipt.status <> 'received' then
    raise exception 'لا يمكن تعديل فاتورة شحنة في الطريق';
  end if;

  v_inventory_change :=
    p_supplier_id is distinct from v_receipt.supplier_id
    or p_received_on is distinct from v_receipt.received_on
    or p_shipping_cost_usd is distinct from v_receipt.shipping_cost_usd
    or p_customs_cost_usd is distinct from v_receipt.customs_cost_usd
    or jsonb_array_length(p_items) <> (
      select count(*) from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
    or exists (
      select 1
      from jsonb_array_elements(p_items) input_line
      where not exists (
        select 1
        from public.inventory_receipt_items old_line
        where old_line.receipt_id = p_receipt_id
          and old_line.product_id = (input_line ->> 'product_id')::bigint
          and old_line.variant_id is not distinct from nullif(input_line ->> 'variant_id', '')::bigint
          and old_line.quantity = (input_line ->> 'quantity')::integer
          and old_line.unit_cost_usd is not distinct from (input_line ->> 'unit_cost_usd')::numeric
      )
    );

  if v_inventory_change and v_receipt.one_time_inventory_edit_used_at is not null then
    raise exception 'تم استخدام التعديل الوحيد لهذه الشحنة';
  end if;

  if v_inventory_change and exists (
    select 1
    from public.inventory_movements movement
    where movement.product_id in (
      select line.product_id
      from public.inventory_receipt_items line
      where line.receipt_id = p_receipt_id
      union
      select (input_line ->> 'product_id')::bigint
      from jsonb_array_elements(p_items) input_line
    )
      and movement.quantity_delta < 0
      and movement.effective_on >= v_receipt.received_on
  ) then
    raise exception 'لا يمكن تصحيح تكلفة الشحنة بعد خروج قطع منها';
  end if;

  select coalesce(v_receipt.paid_before_system_lyd, 0)
       + coalesce(sum(payment.amount_lyd), 0)
  into v_paid_before_system
  from public.supplier_payments payment
  where payment.receipt_id = p_receipt_id;

  if v_paid_before_system > 0
     or exists (
       select 1
       from public.supplier_payments payment
       where payment.receipt_id = p_receipt_id
     ) then
    raise exception 'لا يمكن تعديل الفاتورة بعد تسجيل أول دفعة للمورد';
  end if;

  if v_receipt.created_at <= pg_catalog.clock_timestamp() - interval '5 days' then
    raise exception 'انتهت مهلة التعديل؛ استخدم التصحيح المالي الوحيد';
  end if;

  perform public.edit_inventory_receipt_unlocked(
    p_receipt_id,
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    p_items
  );

  if v_inventory_change then
    update public.inventory_receipts
    set one_time_inventory_edit_used_at = pg_catalog.clock_timestamp()
    where id = p_receipt_id;
  end if;
end;
$$;

alter function public.edit_inventory_receipt_with_invoice_currency(
  uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric
) rename to edit_inventory_receipt_with_invoice_currency_before_one_time;

revoke all on function public.edit_inventory_receipt_with_invoice_currency_before_one_time(
  uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric
) from public, anon, authenticated, service_role;

create function public.edit_inventory_receipt_with_invoice_currency(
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
  v_receipt public.inventory_receipts%rowtype;
  v_source_change boolean;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتعديل فواتير الشحن';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'بيانات أصناف الفاتورة غير صحيحة';
  end if;

  select *
  into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;

  if not found then
    raise exception 'فاتورة الشحن غير موجودة';
  end if;

  v_source_change :=
    p_invoice_currency is distinct from v_receipt.supplier_invoice_currency
    or p_invoice_exchange_rate is distinct from v_receipt.supplier_invoice_fx_rate_cny_per_usd
    or round(p_invoice_total_original, 2) is distinct from v_receipt.supplier_invoice_total_original
    or jsonb_array_length(p_items) <> (
      select count(*) from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
    or exists (
      select 1
      from jsonb_array_elements(p_items) input_line
      where not exists (
        select 1
        from public.inventory_receipt_items old_line
        where old_line.receipt_id = p_receipt_id
          and old_line.product_id = (input_line ->> 'product_id')::bigint
          and old_line.variant_id is not distinct from nullif(input_line ->> 'variant_id', '')::bigint
          and old_line.quantity = (input_line ->> 'quantity')::integer
          and old_line.supplier_unit_cost_original is not distinct from (input_line ->> 'unit_cost_invoice')::numeric
      )
    );

  if v_source_change and v_receipt.one_time_inventory_edit_used_at is not null then
    raise exception 'تم استخدام التعديل الوحيد لهذه الشحنة';
  end if;
  if v_source_change and exists (
    select 1
    from public.inventory_movements movement
    join public.inventory_receipt_items line on line.product_id = movement.product_id
    where line.receipt_id = p_receipt_id
      and movement.quantity_delta < 0
      and movement.effective_on >= v_receipt.received_on
  ) then
    raise exception 'لا يمكن تصحيح تكلفة الشحنة بعد خروج قطع منها';
  end if;

  perform public.edit_inventory_receipt_with_invoice_currency_before_one_time(
    p_receipt_id,
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    p_items,
    p_invoice_currency,
    p_invoice_exchange_rate,
    p_invoice_total_original
  );

  if v_source_change then
    update public.inventory_receipts
    set one_time_inventory_edit_used_at = coalesce(
      one_time_inventory_edit_used_at,
      pg_catalog.clock_timestamp()
    )
    where id = p_receipt_id;
  end if;
end;
$$;

create function public.correct_received_inventory_receipt_financials_once(
  p_receipt_id uuid,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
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
  v_receipt public.inventory_receipts%rowtype;
  v_items jsonb;
  v_original_total numeric(20, 2);
  v_receipt_line_count integer;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتصحيح فواتير الشحن';
  end if;
  if p_invoice_currency is null or p_invoice_currency not in ('USD', 'CNY') then
    raise exception 'عملة فاتورة المورد غير مدعومة';
  end if;
  if p_invoice_exchange_rate is null
     or p_invoice_exchange_rate <= 0
     or p_invoice_exchange_rate > 1000000 then
    raise exception 'سعر صرف فاتورة المورد غير صحيح';
  end if;
  if p_invoice_currency = 'USD' and p_invoice_exchange_rate <> 1 then
    raise exception 'سعر الدولار لفاتورة USD يجب أن يساوي 1';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'بيانات أصناف الفاتورة غير صحيحة';
  end if;
  if p_shipping_cost_usd is null
     or p_customs_cost_usd is null
     or p_shipping_cost_usd < 0
     or p_customs_cost_usd < 0
     or p_shipping_cost_usd > 1000000000000
     or p_customs_cost_usd > 1000000000000
     or round(p_shipping_cost_usd * 100) <> p_shipping_cost_usd * 100
     or round(p_customs_cost_usd * 100) <> p_customs_cost_usd * 100 then
    raise exception 'تكاليف الشحن والجمارك غير صحيحة';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) input_line
    where coalesce((input_line ->> 'product_id')::bigint, 0) <= 0
       or coalesce((input_line ->> 'quantity')::integer, 0) <= 0
       or coalesce((input_line ->> 'quantity')::integer, 0) > 1000000
       or coalesce((input_line ->> 'unit_cost_invoice')::numeric, -1) < 0
       or coalesce((input_line ->> 'unit_cost_invoice')::numeric, -1) > 1000000
       or round(coalesce((input_line ->> 'unit_cost_invoice')::numeric, -1) * 100)
            <> coalesce((input_line ->> 'unit_cost_invoice')::numeric, -1) * 100
       or (nullif(input_line ->> 'variant_id', '') is not null
           and (input_line ->> 'variant_id')::bigint <= 0)
  ) then
    raise exception 'بيانات الصنف أو تكلفته غير صحيحة';
  end if;
  if exists (
    select 1
    from (
      select
        (input_line ->> 'product_id')::bigint as product_id,
        coalesce(nullif(input_line ->> 'variant_id', '')::bigint, 0) as variant_id
      from jsonb_array_elements(p_items) input_line
      group by 1, 2
      having count(*) > 1
    ) duplicate_lines
  ) then
    raise exception 'لا تكرر المنتج أو اللون نفسه في الفاتورة';
  end if;

  select *
  into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then
    raise exception 'فاتورة الشحنة غير موجودة';
  end if;
  if v_receipt.status <> 'received' then
    raise exception 'يجب تأكيد وصول الشحنة أولاً';
  end if;
  if v_receipt.one_time_inventory_edit_used_at is not null then
    raise exception 'تم استخدام التعديل الوحيد لهذه الشحنة';
  end if;
  if coalesce(v_receipt.exchange_rate, 0) <= 0 then
    raise exception 'لا يمكن تصحيح فاتورة قديمة بلا سعر صرف محفوظ';
  end if;

  select count(*)::integer
  into v_receipt_line_count
  from public.inventory_receipt_items
  where receipt_id = p_receipt_id;
  if v_receipt_line_count <> jsonb_array_length(p_items)
     or exists (
       select 1
       from jsonb_array_elements(p_items) input_line
       where not exists (
         select 1
         from public.inventory_receipt_items old_line
         where old_line.receipt_id = p_receipt_id
           and old_line.product_id = (input_line ->> 'product_id')::bigint
           and old_line.variant_id is not distinct from nullif(input_line ->> 'variant_id', '')::bigint
           and old_line.quantity = (input_line ->> 'quantity')::integer
       )
     ) then
    raise exception 'التصحيح المالي لا يسمح بتغيير المنتجات أو الكميات';
  end if;

  if exists (
    select 1
    from public.inventory_movements movement
    join public.inventory_receipt_items line on line.product_id = movement.product_id
    where line.receipt_id = p_receipt_id
      and movement.quantity_delta < 0
      and movement.effective_on >= v_receipt.received_on
  ) then
    raise exception 'لا يمكن تصحيح تكلفة الشحنة بعد خروج قطع منها';
  end if;

  select round(coalesce(sum(
    (input_line ->> 'quantity')::numeric * (input_line ->> 'unit_cost_invoice')::numeric
  ), 0), 2)
  into v_original_total
  from jsonb_array_elements(p_items) input_line;
  if p_invoice_total_original is null
     or p_invoice_total_original < 0
     or p_invoice_total_original > 1000000000000
     or round(p_invoice_total_original, 2) is distinct from v_original_total then
    raise exception 'إجمالي فاتورة المورد لا يطابق أصناف الشحنة';
  end if;

  select coalesce(
    jsonb_agg(
      input_line.value || jsonb_build_object(
        'unit_cost_usd', case
          when p_invoice_currency = 'CNY'
            then round((input_line.value ->> 'unit_cost_invoice')::numeric / p_invoice_exchange_rate, 2)
          else (input_line.value ->> 'unit_cost_invoice')::numeric
        end
      )
      order by input_line.ordinality
    ),
    '[]'::jsonb
  )
  into v_items
  from jsonb_array_elements(p_items) with ordinality as input_line(value, ordinality);

  perform public.edit_inventory_receipt_unlocked(
    p_receipt_id,
    v_receipt.supplier_id,
    coalesce(v_receipt.invoice_ref, ''),
    v_receipt.received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    coalesce(v_receipt.notes, ''),
    v_items
  );

  update public.inventory_receipt_items item
  set supplier_unit_cost_original = (input_line.value ->> 'unit_cost_invoice')::numeric
  from jsonb_array_elements(p_items) input_line(value)
  where item.receipt_id = p_receipt_id
    and item.product_id = (input_line.value ->> 'product_id')::bigint
    and item.variant_id is not distinct from nullif(input_line.value ->> 'variant_id', '')::bigint
    and item.quantity = (input_line.value ->> 'quantity')::integer;

  update public.inventory_receipts
  set supplier_invoice_currency = p_invoice_currency,
      supplier_invoice_fx_rate_cny_per_usd = p_invoice_exchange_rate,
      supplier_invoice_total_original = v_original_total,
      one_time_inventory_edit_used_at = pg_catalog.clock_timestamp()
  where id = p_receipt_id;
end;
$$;

revoke all on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, service_role;
grant execute on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  to authenticated;

revoke all on function public.edit_inventory_receipt_with_invoice_currency(uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric)
  from public, anon, service_role;
grant execute on function public.edit_inventory_receipt_with_invoice_currency(uuid, bigint, text, date, numeric, numeric, text, jsonb, text, numeric, numeric)
  to authenticated;

revoke all on function public.correct_received_inventory_receipt_financials_once(uuid, numeric, numeric, jsonb, text, numeric, numeric)
  from public, anon, service_role;
grant execute on function public.correct_received_inventory_receipt_financials_once(uuid, numeric, numeric, jsonb, text, numeric, numeric)
  to authenticated;

notify pgrst, 'reload schema';
commit;
