begin;

alter table public.supplier_payments
  add column payment_type text not null default 'unclassified'
    check (payment_type in ('goods', 'shipping', 'unclassified'));

alter table public.inventory_receipts
  add column paid_before_system_type text not null default 'unclassified'
    check (paid_before_system_type in ('goods', 'shipping', 'unclassified'));

comment on column public.supplier_payments.payment_type is
  'Separates supplier payments for goods from freight/customs; historical rows remain unclassified.';
comment on column public.inventory_receipts.paid_before_system_type is
  'Classification of the legacy paid-before-system amount; historical amounts remain unclassified until verified.';

create or replace function public.record_supplier_payment_for_account(
  p_receipt_id uuid,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_account_id text,
  p_notes text default null
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt public.inventory_receipts%rowtype;
  v_paid bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_amount_usd numeric(20, 2);
  v_rate numeric(10, 4);
  v_account public.treasury_accounts;
  v_payment_id bigint;
  v_balance numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or p_currency is null or p_currency not in ('USD', 'LYD')
     or p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من بيانات دفعة المورد';
  end if;
  if (p_currency = 'USD' and round(p_amount, 2) <> p_amount)
     or (p_currency = 'LYD' and p_amount <> trunc(p_amount)) then
    raise exception 'تحقق من دقة المبلغ حسب العملة';
  end if;

  select * into v_account
  from public.treasury_accounts
  where id = p_account_id
  for update;
  if not found or v_account.currency <> p_currency then raise exception 'اختر حساباً بعملة الدفعة'; end if;
  if p_paid_on < v_account.opening_on then raise exception 'تاريخ الدفعة يسبق بداية الحساب'; end if;

  select v_account.opening_balance
       + coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'in'), 0)
       - coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'out'), 0)
    into v_balance
  from public.treasury_transactions transaction
  where transaction.account_id = p_account_id;
  v_balance := coalesce(v_balance, v_account.opening_balance);
  if v_balance < p_amount then raise exception 'الرصيد المتاح في هذا الحساب لا يكفي'; end if;

  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;
  if v_receipt.status <> 'received' then
    raise exception 'حدّث الصفحة لتحديد دفعة البضاعة؛ لا نسجل دفعة غير مصنفة قبل الوصول';
  end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid
  from public.supplier_payments
  where receipt_id = p_receipt_id;
  v_due := coalesce(v_receipt.total_cost_lyd, 0)
    - coalesce(v_receipt.paid_before_system_lyd, 0)
    - v_paid;
  if v_due <= 0 then raise exception 'الشحنة مسددة بالكامل'; end if;

  if p_currency = 'USD' then
    v_amount_usd := p_amount::numeric(20, 2);
    v_amount_lyd := round(p_amount * v_rate)::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدولار يتجاوز الرصيد المتبقي بعد التحويل'; end if;
  else
    v_amount_usd := null;
    v_amount_lyd := p_amount::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدينار يتجاوز الرصيد المتبقي'; end if;
  end if;
  if v_amount_lyd <= 0 then raise exception 'المبلغ أصغر من الحد الذي يمكن تسجيله بالدينار'; end if;

  insert into public.supplier_payments (
    receipt_id, amount_lyd, amount_usd, exchange_rate, paid_on,
    payment_method, bank_name, notes, created_by, treasury_account_id, payment_type
  ) values (
    p_receipt_id, v_amount_lyd, v_amount_usd, v_rate, p_paid_on,
    case when p_account_id in ('cash_lyd', 'cash_usd')
      then 'cash'::public.payment_method
      else 'bank_transfer'::public.payment_method end,
    case when p_account_id in ('cash_lyd', 'cash_usd') then null else v_account.name end,
    nullif(trim(p_notes), ''), auth.uid(), p_account_id, 'unclassified'
  ) returning id into v_payment_id;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_paid_on, 'out', p_amount, v_amount_lyd,
    'supplier_payment', v_payment_id::text,
    coalesce(v_receipt.invoice_ref, 'فاتورة مورد') || ' · المورد ' || v_receipt.supplier_id::text,
    auth.uid()
  );
  return v_payment_id;
end;
$$;

create function public.record_supplier_payment_for_account(
  p_receipt_id uuid,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_account_id text,
  p_payment_type text,
  p_notes text default null
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt public.inventory_receipts%rowtype;
  v_component_cost bigint;
  v_component_paid bigint;
  v_total_paid bigint;
  v_component_due bigint;
  v_total_due bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_amount_usd numeric(20, 2);
  v_rate numeric(10, 4);
  v_account public.treasury_accounts;
  v_payment_id bigint;
  v_balance numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or p_currency is null
     or p_currency not in ('USD', 'LYD')
     or p_paid_on is null
     or p_payment_type is null
     or p_payment_type not in ('goods', 'shipping')
     or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من بيانات دفعة المورد';
  end if;
  if (p_currency = 'USD' and round(p_amount, 2) <> p_amount)
     or (p_currency = 'LYD' and p_amount <> trunc(p_amount)) then
    raise exception 'تحقق من دقة المبلغ حسب العملة';
  end if;

  select * into v_account
  from public.treasury_accounts
  where id = p_account_id
  for update;
  if not found or v_account.currency <> p_currency then raise exception 'اختر حساباً بعملة الدفعة'; end if;
  if p_paid_on < v_account.opening_on then raise exception 'تاريخ الدفعة يسبق بداية الحساب'; end if;

  select v_account.opening_balance
       + coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'in'), 0)
       - coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'out'), 0)
    into v_balance
  from public.treasury_transactions transaction
  where transaction.account_id = p_account_id;
  v_balance := coalesce(v_balance, v_account.opening_balance);
  if v_balance < p_amount then raise exception 'الرصيد المتاح في هذا الحساب لا يكفي'; end if;

  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;
  if p_payment_type = 'shipping' and v_receipt.status <> 'received' then
    raise exception 'لا يمكن سداد الشحن والتخليص قبل تأكيد وصول البضاعة';
  end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  v_component_cost := case
    when p_payment_type = 'goods' then coalesce(v_receipt.goods_cost_lyd, 0)
    else coalesce(v_receipt.shipping_cost_lyd, 0) + coalesce(v_receipt.customs_cost_lyd, 0)
  end;

  select coalesce(sum(payment.amount_lyd), 0)
       + case when v_receipt.paid_before_system_type = p_payment_type
              then coalesce(v_receipt.paid_before_system_lyd, 0)
              else 0 end
    into v_component_paid
  from public.supplier_payments payment
  where payment.receipt_id = p_receipt_id
    and payment.payment_type = p_payment_type;

  select coalesce(sum(payment.amount_lyd), 0)
       + coalesce(v_receipt.paid_before_system_lyd, 0)
    into v_total_paid
  from public.supplier_payments payment
  where payment.receipt_id = p_receipt_id;

  v_component_due := greatest(v_component_cost - v_component_paid, 0);
  v_total_due := greatest(coalesce(v_receipt.total_cost_lyd, 0) - v_total_paid, 0);
  v_due := least(v_component_due, v_total_due);
  if v_due <= 0 then raise exception 'لا يوجد رصيد مستحق لهذه الفئة'; end if;

  if p_currency = 'USD' then
    v_amount_usd := p_amount::numeric(20, 2);
    v_amount_lyd := round(p_amount * v_rate)::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدولار يتجاوز الرصيد المتبقي بعد التحويل'; end if;
  else
    v_amount_usd := null;
    v_amount_lyd := p_amount::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدينار يتجاوز الرصيد المتبقي'; end if;
  end if;
  if v_amount_lyd <= 0 then raise exception 'المبلغ أصغر من الحد الذي يمكن تسجيله بالدينار'; end if;

  insert into public.supplier_payments (
    receipt_id, amount_lyd, amount_usd, exchange_rate, paid_on,
    payment_method, bank_name, notes, created_by, treasury_account_id, payment_type
  ) values (
    p_receipt_id, v_amount_lyd, v_amount_usd, v_rate, p_paid_on,
    case when p_account_id in ('cash_lyd', 'cash_usd')
      then 'cash'::public.payment_method
      else 'bank_transfer'::public.payment_method end,
    case when p_account_id in ('cash_lyd', 'cash_usd') then null else v_account.name end,
    nullif(trim(p_notes), ''), auth.uid(), p_account_id, p_payment_type
  ) returning id into v_payment_id;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_paid_on, 'out', p_amount, v_amount_lyd,
    'supplier_payment', v_payment_id::text,
    coalesce(v_receipt.invoice_ref, 'فاتورة مورد') || ' · المورد ' || v_receipt.supplier_id::text,
    auth.uid()
  );
  return v_payment_id;
end;
$$;

revoke all on function public.record_supplier_payment_for_account(uuid, numeric, text, date, text, text, text)
  from public, anon, service_role;
grant execute on function public.record_supplier_payment_for_account(uuid, numeric, text, date, text, text, text)
  to authenticated;

create function public.reopen_received_inventory_shipment(
  p_receipt_id uuid,
  p_expected_arrival_on date,
  p_paid_before_system_type text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_receipt public.inventory_receipts%rowtype;
  v_pending jsonb := '[]'::jsonb;
  v_line record;
  v_product_stock integer;
  v_unassigned_stock integer;
  v_variant_count integer;
  v_variant_id bigint;
  v_variant_stock integer;
  v_sync_count integer;
  v_sync_movement record;
  v_sync_ids bigint[] := '{}';
  v_quantity bigint;
  v_reversed_quantity bigint := 0;
  v_reconciliation_count integer := 0;
begin
  if not exists (
    select 1
    from public.profiles profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
      and profile.is_owner
  ) then
    raise exception 'هذا الإجراء متاح للمالك فقط';
  end if;
  if p_receipt_id is null or p_expected_arrival_on is null
     or p_expected_arrival_on < current_date
     or p_paid_before_system_type is null
     or p_paid_before_system_type not in ('goods', 'shipping', 'unclassified') then
    raise exception 'تحقق من تاريخ الوصول وتصنيف المبلغ السابق للنظام';
  end if;

  select * into v_receipt
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'فاتورة الشحنة غير موجودة'; end if;
  if v_receipt.status = 'in_transit' then
    return pg_catalog.jsonb_build_object('already_processed', true, 'receipt_id', p_receipt_id);
  end if;
  if v_receipt.status <> 'received' then raise exception 'حالة الشحنة الحالية لا تسمح بعكس الوصول'; end if;

  if not exists (select 1 from public.inventory_receipt_items where receipt_id = p_receipt_id) then
    raise exception 'لا توجد أصناف مستلمة يمكن عكسها';
  end if;

  if exists (
    with receipt_quantity as (
      select product_id, sum(quantity)::bigint as quantity
      from public.inventory_receipt_items
      where receipt_id = p_receipt_id
      group by product_id
    ),
    recorded_purchase as (
      select product_id, sum(quantity_delta)::bigint as quantity
      from public.inventory_movements
      where source_type = 'purchase' and source_ref = p_receipt_id::text
      group by product_id
    )
    select 1
    from receipt_quantity line
    left join recorded_purchase movement using (product_id)
    where line.quantity <> coalesce(movement.quantity, 0)
  ) then
    raise exception 'حركة شراء المخزون لا تطابق كميات الفاتورة؛ أوقفنا التصحيح';
  end if;

  if exists (
    select 1
    from public.inventory_movements movement
    where movement.product_id in (
      select distinct product_id from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
      and movement.quantity_delta < 0
      and movement.effective_on >= v_receipt.received_on
  ) then
    raise exception 'سُجل خروج مخزون بعد الوصول؛ أوقفنا عكس الشحنة';
  end if;

  for v_line in
    select item.*
    from public.inventory_receipt_items item
    where item.receipt_id = p_receipt_id
    order by item.id
  loop
    select product.stock, product.unassigned_stock
      into v_product_stock, v_unassigned_stock
    from public.products product
    where product.id = v_line.product_id
    for update;
    if not found then raise exception 'أحد منتجات الفاتورة غير موجود'; end if;

    select sum(item.quantity)::bigint into v_quantity
    from public.inventory_receipt_items item
    where item.receipt_id = p_receipt_id and item.product_id = v_line.product_id;
    if v_product_stock <> v_quantity then
      raise exception 'مخزون المنتج % لا يطابق كمية هذه الفاتورة؛ أوقفنا العكس', v_line.product_name;
    end if;

    v_variant_id := v_line.variant_id;
    if v_variant_id is not null then
      select variant.stock into v_variant_stock
      from public.product_variants variant
      where variant.id = v_variant_id
        and variant.product_id = v_line.product_id
        and variant.is_active
      for update;
      if not found or v_variant_stock < v_line.quantity then
        raise exception 'مخزون لون المنتج % لا يكفي لعكس الفاتورة', v_line.product_name;
      end if;
    elsif v_unassigned_stock >= v_line.quantity then
      v_variant_id := null;
    else
      select count(*)::integer, min(variant.id), min(variant.stock)
        into v_variant_count, v_variant_id, v_variant_stock
      from public.product_variants variant
      where variant.product_id = v_line.product_id
        and variant.is_active
        and variant.stock > 0;
      if v_variant_count <> 1 or v_variant_stock <> v_line.quantity then
        raise exception 'تعذر مطابقة كمية المنتج % مع لون واحد محدد؛ أوقفنا العكس', v_line.product_name;
      end if;

      select count(*)::integer into v_sync_count
      from public.inventory_movements movement
      join public.product_variants variant
        on variant.id = v_variant_id
       and variant.product_id = movement.product_id
      where movement.source_type = 'stock_adjustment'
        and movement.source_ref is null
        and movement.effective_on >= v_receipt.received_on
        and movement.created_at = variant.created_at
        and movement.quantity_delta = variant.stock
        and movement.product_id = v_line.product_id;
      if v_sync_count <> 1 then
        raise exception 'تعذر مطابقة سجل زيادة المخزون للون المنتج %؛ أوقفنا العكس', v_line.product_name;
      end if;
      select movement.id, movement.product_id, movement.quantity_delta, movement.value_delta_lyd, movement.unit_cost_lyd
        into v_sync_movement
      from public.inventory_movements movement
      join public.product_variants variant
        on variant.id = v_variant_id
       and variant.product_id = movement.product_id
      where movement.source_type = 'stock_adjustment'
        and movement.source_ref is null
        and movement.effective_on >= v_receipt.received_on
        and movement.created_at = variant.created_at
        and movement.quantity_delta = variant.stock
        and movement.product_id = v_line.product_id;
      v_sync_ids := array_append(v_sync_ids, v_sync_movement.id);
    end if;

    v_pending := v_pending || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'product_id', v_line.product_id,
      'variant_id', v_variant_id,
      'quantity', v_line.quantity,
      'unit_cost_usd', v_line.unit_cost_usd,
      'unit_cost_invoice', v_line.supplier_unit_cost_original,
      '_receipt_item_id', v_line.id
    ));
  end loop;

  if exists (
    select 1
    from public.inventory_movements movement
    where movement.product_id in (
      select distinct product_id from public.inventory_receipt_items where receipt_id = p_receipt_id
    )
      and movement.effective_on >= v_receipt.received_on
      and not (movement.source_type = 'purchase' and movement.source_ref = p_receipt_id::text)
      and not (movement.id = any(v_sync_ids))
  ) then
    raise exception 'توجد حركات مخزون أخرى غير مرتبطة بهذه الفاتورة؛ أوقفنا العكس';
  end if;

  for v_line in select value from jsonb_array_elements(v_pending)
  loop
    select landed_cost_lyd into v_quantity
    from public.inventory_receipt_items
    where id = (v_line.value ->> '_receipt_item_id')::bigint;

    perform pg_catalog.set_config('app.inventory_source', 'stock_adjustment', true);
    perform pg_catalog.set_config('app.inventory_ref', 'shipment-reopen:' || p_receipt_id::text, true);
    perform pg_catalog.set_config('app.inventory_effective_on', current_date::text, true);
    perform pg_catalog.set_config('app.inventory_value_delta_lyd', (-v_quantity)::text, true);

    if nullif(v_line.value ->> 'variant_id', '') is not null then
      update public.product_variants
      set stock = stock - (v_line.value ->> 'quantity')::integer
      where id = (v_line.value ->> 'variant_id')::bigint
        and product_id = (v_line.value ->> 'product_id')::bigint
        and is_active
        and stock >= (v_line.value ->> 'quantity')::integer;
    else
      update public.products
      set stock = stock - (v_line.value ->> 'quantity')::integer
      where id = (v_line.value ->> 'product_id')::bigint
        and unassigned_stock >= (v_line.value ->> 'quantity')::integer;
    end if;
    if not found then raise exception 'تعذر عكس كمية أحد أصناف الشحنة'; end if;
    v_reversed_quantity := v_reversed_quantity + (v_line.value ->> 'quantity')::integer;
  end loop;

  for v_sync_movement in
    select movement.*
    from public.inventory_movements movement
    where movement.id = any(v_sync_ids)
  loop
    insert into public.inventory_movements (
      product_id, effective_on, quantity_delta, value_delta_lyd,
      source_type, source_ref, unit_cost_lyd, actor_id
    ) values (
      v_sync_movement.product_id,
      current_date,
      -v_sync_movement.quantity_delta,
      -v_sync_movement.value_delta_lyd,
      'stock_adjustment',
      'shipment-reopen-variant-sync:' || p_receipt_id::text,
      v_sync_movement.unit_cost_lyd,
      public.current_admin_actor_id()
    );
    v_reconciliation_count := v_reconciliation_count + 1;
  end loop;

  perform pg_catalog.set_config('app.inventory_value_delta_lyd', '', true);
  perform pg_catalog.set_config('app.inventory_source', '', true);
  perform pg_catalog.set_config('app.inventory_ref', '', true);
  perform pg_catalog.set_config('app.inventory_effective_on', '', true);

  select coalesce(
    pg_catalog.jsonb_agg(
      value - '_receipt_item_id'
      order by ordinality
    ),
    '[]'::jsonb
  )
  into v_pending
  from jsonb_array_elements(v_pending) with ordinality as pending(value, ordinality);

  delete from public.inventory_receipt_items where receipt_id = p_receipt_id;
  update public.inventory_receipts
  set status = 'in_transit',
      expected_arrival_on = p_expected_arrival_on,
      arrived_on = null,
      pending_items = v_pending,
      arrival_idempotency_key = gen_random_uuid(),
      paid_before_system_type = p_paid_before_system_type
  where id = p_receipt_id;

  return pg_catalog.jsonb_build_object(
    'already_processed', false,
    'receipt_id', p_receipt_id,
    'reversed_quantity', v_reversed_quantity,
    'variant_movement_reconciliations', v_reconciliation_count,
    'expected_arrival_on', p_expected_arrival_on,
    'paid_before_system_type', p_paid_before_system_type
  );
end;
$$;

revoke all on function public.reopen_received_inventory_shipment(uuid, date, text)
  from public, anon, service_role;
grant execute on function public.reopen_received_inventory_shipment(uuid, date, text)
  to authenticated;

notify pgrst, 'reload schema';
commit;
