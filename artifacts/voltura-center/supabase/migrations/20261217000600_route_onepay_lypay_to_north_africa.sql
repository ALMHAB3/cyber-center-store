alter table public.manual_sales
  add column payment_method public.payment_method;

alter table public.orders
  add column payment_received_at timestamptz;

create index orders_payment_received_at_idx
  on public.orders (payment_received_at desc)
  where payment_received_at is not null;

alter table public.treasury_transactions
  drop constraint if exists treasury_transactions_source_type_check;

alter table public.treasury_transactions
  add constraint treasury_transactions_source_type_check
  check (source_type in (
    'external_income',
    'cash_out',
    'expense_payment',
    'supplier_payment',
    'external_sale',
    'web_order_payment'
  ));

create or replace function public.guard_order_payment_received_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_received_at is distinct from old.payment_received_at
     and current_setting('app.confirm_order_payment_received', true) is distinct from 'on' then
    raise exception 'يجب تأكيد استلام التحويل من إجراء الإدارة';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_payment_received_at_guard on public.orders;
create trigger orders_payment_received_at_guard
before update of payment_received_at on public.orders
for each row execute function public.guard_order_payment_received_at();

create or replace function public.confirm_order_payment_received(p_order_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_transaction public.treasury_transactions;
  v_received_at timestamptz;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found then raise exception 'الطلب غير موجود'; end if;

  if v_order.payment_method not in ('onepay'::public.payment_method, 'lypay'::public.payment_method) then
    raise exception 'هذا الطلب لا يستخدم ون باي أو لي باي';
  end if;
  if v_order.total <= 0 then raise exception 'إجمالي الطلب غير صحيح'; end if;

  if v_order.payment_received_at is not null then
    return jsonb_build_object(
      'already_received', true,
      'payment_received_at', v_order.payment_received_at,
      'account_id', 'north_africa_bank'
    );
  end if;

  if not exists (
    select 1 from public.treasury_accounts
    where id = 'north_africa_bank' and currency = 'LYD'
  ) then
    raise exception 'حساب مصرف شمال أفريقيا غير مهيأ';
  end if;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    'north_africa_bank',
    (now() at time zone 'Africa/Tripoli')::date,
    'in',
    v_order.total,
    v_order.total,
    'web_order_payment',
    v_order.id::text,
    case
      when v_order.payment_method = 'onepay'::public.payment_method then 'تحويل ون باي للطلب ' || v_order.order_number
      else 'تحويل لي باي للطلب ' || v_order.order_number
    end,
    auth.uid()
  )
  on conflict (source_type, source_ref) do nothing;

  select * into v_transaction
  from public.treasury_transactions
  where source_type = 'web_order_payment'
    and source_ref = v_order.id::text
  for update;
  if not found then raise exception 'تعذر العثور على قيد التحويل'; end if;
  if v_transaction.account_id <> 'north_africa_bank'
     or v_transaction.direction <> 'in'
     or v_transaction.amount_original <> v_order.total
     or v_transaction.amount_lyd <> v_order.total then
    raise exception 'تعذر مطابقة قيد التحويل مع مبلغ الطلب';
  end if;

  perform set_config('app.confirm_order_payment_received', 'on', true);
  update public.orders
  set payment_received_at = now()
  where id = v_order.id
  returning payment_received_at into v_received_at;

  return jsonb_build_object(
    'already_received', false,
    'payment_received_at', v_received_at,
    'account_id', 'north_africa_bank'
  );
end;
$$;

revoke execute on function public.confirm_order_payment_received(uuid) from public, anon;
grant execute on function public.confirm_order_payment_received(uuid) to authenticated;

drop function if exists public.record_external_sale_with_customer(
  text, text, text, uuid, text, text, date, text, text, jsonb
);

create function public.record_external_sale_with_customer(
  p_customer_name text,
  p_customer_phone text,
  p_customer_city text,
  p_payment_method public.payment_method,
  p_idempotency_key uuid,
  p_source text,
  p_source_name text,
  p_sale_date date,
  p_currency text,
  p_account_id text,
  p_items jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_sale_id uuid;
  v_existing public.manual_sales;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_customer_name is null or char_length(btrim(p_customer_name)) not between 3 and 80 then
    raise exception 'أدخل اسم الزبون';
  end if;
  if p_customer_phone is null or p_customer_phone !~ '^09[1-6][0-9]{7}$' then
    raise exception 'أدخل رقم هاتف ليبي صحيح';
  end if;
  if p_customer_city is null or char_length(btrim(p_customer_city)) not between 2 and 80 then
    raise exception 'أدخل مدينة الزبون';
  end if;

  if p_payment_method = 'cash'::public.payment_method
     and p_account_id not in ('cash_lyd', 'cash_usd') then
    raise exception 'اختر حساب النقد المناسب';
  end if;
  if p_payment_method = 'bank_transfer'::public.payment_method
     and p_account_id in ('cash_lyd', 'cash_usd') then
    raise exception 'اختر حساباً مصرفياً للتحويل';
  end if;
  if p_payment_method in ('onepay'::public.payment_method, 'lypay'::public.payment_method)
     and (p_currency <> 'LYD' or p_account_id <> 'north_africa_bank') then
    raise exception 'يجب تسجيل ون باي ولي باي بالدينار في مصرف شمال أفريقيا';
  end if;

  v_result := public.record_external_sale(
    p_idempotency_key,
    p_source,
    p_source_name,
    p_sale_date,
    p_currency,
    p_account_id,
    p_items
  );
  v_sale_id := (v_result ->> 'id')::uuid;

  select * into v_existing
  from public.manual_sales
  where id = v_sale_id
  for update;

  if v_existing.customer_name is not null then
    if v_existing.customer_name is distinct from btrim(p_customer_name)
       or v_existing.customer_phone is distinct from p_customer_phone
       or v_existing.customer_city is distinct from btrim(p_customer_city)
       or v_existing.account_id is distinct from p_account_id
       or v_existing.currency is distinct from p_currency
       or (v_existing.payment_method is not null and v_existing.payment_method is distinct from p_payment_method) then
      raise exception 'مفتاح العملية مرتبط ببيانات أو طريقة دفع مختلفة';
    end if;
    update public.manual_sales
    set payment_method = p_payment_method
    where id = v_sale_id and payment_method is null;
  else
    update public.manual_sales
    set customer_name = btrim(p_customer_name),
        customer_phone = p_customer_phone,
        customer_city = btrim(p_customer_city),
        payment_method = p_payment_method
    where id = v_sale_id;
  end if;

  return v_result;
end;
$$;

revoke execute on function public.record_external_sale_with_customer(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) from public, anon;
grant execute on function public.record_external_sale_with_customer(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) to authenticated;
