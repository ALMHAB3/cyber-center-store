alter table public.accounting_external_income
  add column if not exists bank_name text;

alter table public.accounting_expense_payments
  add column if not exists bank_name text;

alter table public.supplier_payments
  drop constraint if exists supplier_payments_bank_name_check;

alter table public.accounting_external_income
  add constraint accounting_external_income_bank_name_check
  check (
    (bank_name is null or char_length(trim(bank_name)) between 2 and 120)
    and (payment_method <> 'bank_transfer' or bank_name is not null)
    and (payment_method = 'bank_transfer' or bank_name is null)
  ) not valid;

alter table public.accounting_expense_payments
  add constraint accounting_expense_payments_bank_name_check
  check (
    (bank_name is null or char_length(trim(bank_name)) between 2 and 120)
    and (payment_method <> 'bank_transfer' or bank_name is not null)
    and (payment_method = 'bank_transfer' or bank_name is null)
  ) not valid;

alter table public.supplier_payments
  add constraint supplier_payments_bank_name_check
  check (
    (bank_name is null or char_length(trim(bank_name)) between 2 and 120)
    and (payment_method <> 'bank_transfer' or bank_name is not null)
    and (payment_method = 'bank_transfer' or bank_name is null)
  ) not valid;

create or replace function public.validate_treasury_bank_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_method = 'bank_transfer' then
    if char_length(trim(coalesce(new.bank_name, ''))) not between 2 and 120 then
      raise exception 'اكتب اسم المصرف للتحويل المصرفي';
    end if;
    new.bank_name := trim(new.bank_name);
  elsif nullif(trim(coalesce(new.bank_name, '')), '') is not null then
    raise exception 'لا تسجل مصرفاً عند الحركة النقدية';
  else
    new.bank_name := null;
  end if;
  return new;
end;
$$;

drop trigger if exists accounting_external_income_bank_name_guard on public.accounting_external_income;
create trigger accounting_external_income_bank_name_guard
  before insert or update on public.accounting_external_income
  for each row execute function public.validate_treasury_bank_name();

drop trigger if exists accounting_expense_payments_bank_name_guard on public.accounting_expense_payments;
create trigger accounting_expense_payments_bank_name_guard
  before insert or update on public.accounting_expense_payments
  for each row execute function public.validate_treasury_bank_name();

drop trigger if exists supplier_payments_bank_name_guard on public.supplier_payments;
create trigger supplier_payments_bank_name_guard
  before insert or update on public.supplier_payments
  for each row execute function public.validate_treasury_bank_name();

create or replace function public.record_supplier_payment_currency(
  p_receipt_id uuid,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_bank_name text default null,
  p_notes text default null
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_paid_before_system bigint;
  v_paid bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_amount_usd numeric(20, 2);
  v_rate numeric(10, 4);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000 then
    raise exception 'أدخل مبلغاً صحيحاً أكبر من صفر';
  end if;
  if p_currency is null or p_currency not in ('USD', 'LYD') then raise exception 'اختر الدولار أو الدينار'; end if;
  if p_currency = 'USD' and round(p_amount, 2) <> p_amount then
    raise exception 'أدخل الدولار بدقة سنتين كحد أقصى بعد الفاصلة';
  end if;
  if p_currency = 'LYD' and round(p_amount) <> p_amount then
    raise exception 'أدخل الدينار كعدد صحيح';
  end if;
  if p_payment_method not in ('cash', 'bank_transfer') then
    raise exception 'طريقة الدفع غير متاحة في الخزينة';
  end if;
  if p_payment_method = 'bank_transfer' then
    if char_length(trim(coalesce(p_bank_name, ''))) not between 2 and 120 then
      raise exception 'اكتب اسم المصرف الذي حُولت إليه الدفعة';
    end if;
  elsif nullif(trim(coalesce(p_bank_name, '')), '') is not null then
    raise exception 'لا تختَر مصرفاً عند الدفع النقدي';
  end if;
  if p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تاريخ الدفع أو الملاحظات غير صحيحة';
  end if;

  select total_cost_lyd, paid_before_system_lyd
    into v_total, v_paid_before_system
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select coalesce(sum(amount_lyd), 0) into v_paid
  from public.supplier_payments
  where receipt_id = p_receipt_id;
  v_due := v_total - v_paid_before_system - v_paid;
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
    payment_method, bank_name, notes, created_by
  ) values (
    p_receipt_id, v_amount_lyd, v_amount_usd, v_rate, p_paid_on,
    p_payment_method, nullif(trim(p_bank_name), ''), nullif(trim(p_notes), ''), auth.uid()
  );
  return v_amount_lyd;
end;
$$;

revoke execute on function public.record_supplier_payment_currency(uuid, numeric, text, date, public.payment_method, text, text) from public, anon;
grant execute on function public.record_supplier_payment_currency(uuid, numeric, text, date, public.payment_method, text, text) to authenticated;

drop function if exists public.record_treasury_cash_out(text, text, numeric, text, date, public.payment_method, text, uuid);
create function public.record_treasury_cash_out(
  p_category text,
  p_description text,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text,
  p_created_by uuid,
  p_bank_name text default null
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_expense_id bigint;
  v_amount_lyd bigint;
begin
  if not public.is_admin() or p_created_by is distinct from auth.uid() then
    raise exception 'غير مصرح';
  end if;
  if char_length(trim(coalesce(p_category, ''))) not between 2 and 80
     or char_length(trim(coalesce(p_description, ''))) not between 2 and 240
     or p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or round(p_amount, 2) <> p_amount
     or p_currency is null or p_currency not in ('LYD', 'USD')
     or p_paid_on is null
     or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من بيانات إيصال الصرف';
  end if;
  if p_payment_method not in ('cash', 'bank_transfer') then
    raise exception 'طريقة الصرف غير متاحة في الخزينة';
  end if;
  if p_payment_method = 'bank_transfer' then
    if char_length(trim(coalesce(p_bank_name, ''))) not between 2 and 120 then
      raise exception 'اكتب اسم المصرف الذي خرج منه التحويل';
    end if;
  elsif nullif(trim(coalesce(p_bank_name, '')), '') is not null then
    raise exception 'لا تختَر مصرفاً عند الصرف النقدي';
  end if;

  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, amount_original, currency,
    exchange_rate_lyd, incurred_on, created_by
  ) values (
    'operating', trim(p_category), trim(p_description), 1, p_amount, p_currency,
    1, p_paid_on, p_created_by
  )
  returning id, amount_lyd into v_expense_id, v_amount_lyd;

  insert into public.accounting_expense_payments (
    expense_id, amount_lyd, paid_on, payment_method, bank_name, notes, created_by
  ) values (
    v_expense_id, v_amount_lyd, p_paid_on, p_payment_method,
    nullif(trim(p_bank_name), ''), nullif(trim(coalesce(p_notes, '')), ''), p_created_by
  );
  return v_expense_id;
end;
$$;

revoke execute on function public.record_treasury_cash_out(text, text, numeric, text, date, public.payment_method, text, uuid, text) from public, anon;
grant execute on function public.record_treasury_cash_out(text, text, numeric, text, date, public.payment_method, text, uuid, text) to authenticated;

drop function if exists public.record_accounting_expense_payment(bigint, bigint, date, public.payment_method, text);
create function public.record_accounting_expense_payment(
  p_expense_id bigint,
  p_amount_lyd bigint,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text default null,
  p_bank_name text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_paid bigint;
  v_id bigint;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount_lyd <= 0 then raise exception 'أدخل مبلغاً أكبر من صفر'; end if;
  if p_payment_method not in ('cash', 'bank_transfer') then raise exception 'طريقة الدفع غير متاحة'; end if;
  if p_payment_method = 'bank_transfer' then
    if char_length(trim(coalesce(p_bank_name, ''))) not between 2 and 120 then raise exception 'اكتب اسم المصرف'; end if;
  elsif nullif(trim(coalesce(p_bank_name, '')), '') is not null then
    raise exception 'لا تختَر مصرفاً عند الدفع النقدي';
  end if;
  select amount_lyd into v_total from public.accounting_expenses where id = p_expense_id for update;
  if not found then raise exception 'المصروف غير موجود'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid from public.accounting_expense_payments where expense_id = p_expense_id;
  if v_paid + p_amount_lyd > v_total then raise exception 'المبلغ يتجاوز المتبقي من المصروف'; end if;
  insert into public.accounting_expense_payments (expense_id, amount_lyd, paid_on, payment_method, bank_name, notes, created_by)
  values (p_expense_id, p_amount_lyd, p_paid_on, p_payment_method, nullif(trim(p_bank_name), ''), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.record_accounting_expense_payment(bigint, bigint, date, public.payment_method, text, text) from public, anon;
grant execute on function public.record_accounting_expense_payment(bigint, bigint, date, public.payment_method, text, text) to authenticated;

create or replace function public.admin_treasury_method_balances()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_opening_date date;
  v_opening_cash bigint := 0;
  v_opening_bank bigint := 0;
  v_cash_sales bigint := 0;
  v_bank_sales bigint := 0;
  v_cash_income bigint := 0;
  v_bank_income bigint := 0;
  v_cash_supplier_paid bigint := 0;
  v_bank_supplier_paid bigint := 0;
  v_cash_expense_paid bigint := 0;
  v_bank_expense_paid bigint := 0;
  v_cash_balance bigint := 0;
  v_bank_balance bigint := 0;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;

  select as_of_date, cash_lyd, bank_lyd
    into v_opening_date, v_opening_cash, v_opening_bank
  from public.accounting_opening_balances
  where id = 1;

  if v_opening_date is null then
    select min(activity_date) into v_opening_date
    from (
      select (created_at at time zone 'Africa/Tripoli')::date as activity_date from public.orders
      union all
      select received_on from public.accounting_external_income
      union all
      select paid_on from public.supplier_payments
      union all
      select paid_on from public.accounting_expense_payments
    ) activities;
  end if;
  v_opening_date := coalesce(v_opening_date, (now() at time zone 'Africa/Tripoli')::date);
  v_opening_cash := coalesce(v_opening_cash, 0);
  v_opening_bank := coalesce(v_opening_bank, 0);

  select
    coalesce(sum(total) filter (where payment_method = 'cash'), 0)::bigint,
    coalesce(sum(total) filter (where payment_method <> 'cash'), 0)::bigint
  into v_cash_sales, v_bank_sales
  from public.orders
  where status = 'delivered'
    and (updated_at at time zone 'Africa/Tripoli')::date >= v_opening_date;

  select
    coalesce(sum(amount_lyd) filter (where payment_method = 'cash'), 0)::bigint,
    coalesce(sum(amount_lyd) filter (where payment_method <> 'cash'), 0)::bigint
  into v_cash_income, v_bank_income
  from public.accounting_external_income
  where received_on >= v_opening_date;

  select
    coalesce(sum(amount_lyd) filter (where payment_method = 'cash'), 0)::bigint,
    coalesce(sum(amount_lyd) filter (where payment_method <> 'cash'), 0)::bigint
  into v_cash_supplier_paid, v_bank_supplier_paid
  from public.supplier_payments
  where paid_on >= v_opening_date;

  select
    coalesce(sum(amount_lyd) filter (where payment_method = 'cash'), 0)::bigint,
    coalesce(sum(amount_lyd) filter (where payment_method <> 'cash'), 0)::bigint
  into v_cash_expense_paid, v_bank_expense_paid
  from public.accounting_expense_payments
  where paid_on >= v_opening_date;

  v_cash_balance := v_opening_cash + v_cash_sales + v_cash_income - v_cash_supplier_paid - v_cash_expense_paid;
  v_bank_balance := v_opening_bank + v_bank_sales + v_bank_income - v_bank_supplier_paid - v_bank_expense_paid;

  return jsonb_build_object(
    'cash_balance_lyd', v_cash_balance,
    'bank_balance_lyd', v_bank_balance,
    'cash_sales_estimate_lyd', v_cash_sales,
    'bank_sales_estimate_lyd', v_bank_sales,
    'cash_income_lyd', v_cash_income,
    'bank_income_lyd', v_bank_income,
    'cash_supplier_paid_lyd', v_cash_supplier_paid,
    'bank_supplier_paid_lyd', v_bank_supplier_paid,
    'cash_expense_paid_lyd', v_cash_expense_paid,
    'bank_expense_paid_lyd', v_bank_expense_paid
  );
end;
$$;

revoke execute on function public.admin_treasury_method_balances() from public, anon;
grant execute on function public.admin_treasury_method_balances() to authenticated;

notify pgrst, 'reload schema';
