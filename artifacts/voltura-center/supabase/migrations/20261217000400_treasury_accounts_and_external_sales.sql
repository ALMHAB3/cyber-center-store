create table public.treasury_accounts (
  id text primary key check (id in (
    'north_africa_bank',
    'national_commercial_bank',
    'cash_lyd',
    'cash_usd',
    'foreign_currency_usd'
  )),
  name text not null,
  currency text not null check (currency in ('LYD', 'USD')),
  opening_balance numeric(20, 2) not null default 0 check (opening_balance >= 0),
  opening_on date not null default current_date,
  updated_at timestamptz not null default now()
);

insert into public.treasury_accounts (id, name, currency) values
  ('north_africa_bank', 'مصرف شمال أفريقيا', 'LYD'),
  ('national_commercial_bank', 'المصرف التجاري الوطني', 'LYD'),
  ('cash_lyd', 'نقداً بالدينار الليبي', 'LYD'),
  ('cash_usd', 'نقداً بالدولار الأمريكي', 'USD'),
  ('foreign_currency_usd', 'حساب العملات الأجنبية · USD', 'USD');

create table public.treasury_transactions (
  id bigint generated always as identity primary key,
  account_id text not null references public.treasury_accounts (id) on delete restrict,
  effective_on date not null,
  direction text not null check (direction in ('in', 'out')),
  amount_original numeric(20, 2) not null check (amount_original > 0),
  amount_lyd bigint not null check (amount_lyd > 0),
  source_type text not null check (source_type in (
    'external_income',
    'cash_out',
    'expense_payment',
    'supplier_payment',
    'external_sale'
  )),
  source_ref text not null,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (source_type, source_ref)
);
create index treasury_transactions_account_date_idx
  on public.treasury_transactions (account_id, effective_on desc, id desc);

create table public.manual_sales (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  source text not null check (source in ('social_page', 'in_person')),
  source_name text check (source_name is null or char_length(trim(source_name)) <= 120),
  sale_date date not null,
  currency text not null check (currency in ('LYD', 'USD')),
  account_id text not null references public.treasury_accounts (id) on delete restrict,
  exchange_rate_lyd numeric(10, 4) not null check (exchange_rate_lyd > 0),
  total_original numeric(20, 2) not null check (total_original > 0),
  total_lyd bigint not null check (total_lyd > 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index manual_sales_date_idx on public.manual_sales (sale_date desc, id);

create table public.manual_sale_items (
  id bigint generated always as identity primary key,
  sale_id uuid not null references public.manual_sales (id) on delete restrict,
  product_id bigint not null references public.products (id) on delete restrict,
  variant_id bigint references public.product_variants (id) on delete restrict,
  product_name text not null,
  variant_name text,
  sku text,
  quantity integer not null check (quantity > 0),
  unit_price numeric(20, 2) not null check (unit_price > 0),
  line_total numeric(20, 2) not null check (line_total > 0),
  unit_cost_lyd bigint not null default 0 check (unit_cost_lyd >= 0),
  cost_total_lyd bigint not null default 0 check (cost_total_lyd >= 0)
);
create index manual_sale_items_sale_idx on public.manual_sale_items (sale_id, id);

alter table public.accounting_external_income
  add column treasury_account_id text references public.treasury_accounts (id) on delete restrict;
alter table public.accounting_expense_payments
  add column treasury_account_id text references public.treasury_accounts (id) on delete restrict;
alter table public.supplier_payments
  add column treasury_account_id text references public.treasury_accounts (id) on delete restrict;

alter table public.inventory_movements
  drop constraint if exists inventory_movements_source_type_check;
alter table public.inventory_movements
  add constraint inventory_movements_source_type_check
  check (source_type in ('opening', 'purchase', 'stock_adjustment', 'external_sale'));

alter table public.treasury_accounts enable row level security;
alter table public.treasury_transactions enable row level security;
alter table public.manual_sales enable row level security;
alter table public.manual_sale_items enable row level security;

create policy "treasury_accounts: admin read"
  on public.treasury_accounts for select to authenticated
  using (public.is_admin());
create policy "treasury_transactions: admin read"
  on public.treasury_transactions for select to authenticated
  using (public.is_admin());
create policy "manual_sales: admin read"
  on public.manual_sales for select to authenticated
  using (public.is_admin());
create policy "manual_sale_items: admin read"
  on public.manual_sale_items for select to authenticated
  using (public.is_admin());

grant select on public.treasury_accounts, public.treasury_transactions,
  public.manual_sales, public.manual_sale_items to authenticated;
revoke all on public.treasury_accounts, public.treasury_transactions,
  public.manual_sales, public.manual_sale_items from anon;
revoke insert, update, delete on public.treasury_accounts, public.treasury_transactions,
  public.manual_sales, public.manual_sale_items from authenticated;

create or replace function public.admin_treasury_account_balances()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate numeric(10, 4);
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', balances.id,
      'name', balances.name,
      'currency', balances.currency,
      'opening_balance', balances.opening_balance,
      'opening_on', balances.opening_on,
      'income', balances.income,
      'outgoing', balances.outgoing,
      'balance', balances.opening_balance + balances.income - balances.outgoing,
      'balance_lyd', case
        when balances.currency = 'LYD'
          then round(balances.opening_balance + balances.income - balances.outgoing)::bigint
        else round((balances.opening_balance + balances.income - balances.outgoing) * v_rate)::bigint
      end
    ) order by balances.id
  ), '[]'::jsonb)
  into v_result
  from (
    select
      account.id,
      account.name,
      account.currency,
      account.opening_balance,
      account.opening_on,
      coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'in'), 0)::numeric(20, 2) as income,
      coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'out'), 0)::numeric(20, 2) as outgoing
    from public.treasury_accounts account
    left join public.treasury_transactions transaction on transaction.account_id = account.id
    group by account.id
  ) balances;
  return v_result;
end;
$$;

revoke execute on function public.admin_treasury_account_balances() from public, anon;
grant execute on function public.admin_treasury_account_balances() to authenticated;

create or replace function public.set_treasury_opening_balances(p_balances jsonb, p_opening_on date)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_account public.treasury_accounts;
  v_amount numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_opening_on is null or p_balances is null or jsonb_typeof(p_balances) <> 'array'
     or jsonb_array_length(p_balances) <> 5 then
    raise exception 'أدخل رصيداً افتتاحياً لكل حساب والتاريخ';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_balances) item(value)
    where coalesce(item.value ->> 'id', '') not in (
      'north_africa_bank', 'national_commercial_bank', 'cash_lyd', 'cash_usd', 'foreign_currency_usd'
    )
       or coalesce(item.value ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
  ) or (
    select count(distinct item.value ->> 'id')
    from jsonb_array_elements(p_balances) item(value)
  ) <> 5 then
    raise exception 'تحقق من مبالغ الحسابات';
  end if;

  for v_item in select item.value from jsonb_array_elements(p_balances) item(value)
  loop
    v_amount := (v_item ->> 'amount')::numeric(20, 2);
    select * into v_account from public.treasury_accounts where id = (v_item ->> 'id') for update;
    if v_amount > 1000000000000
       or (v_account.currency = 'LYD' and v_amount <> trunc(v_amount)) then
      raise exception 'تحقق من مبلغ الحساب %', v_account.name;
    end if;
    if exists (select 1 from public.treasury_transactions where account_id = v_account.id) then
      raise exception 'لا يمكن تعديل رصيد حساب بدأ استخدامه';
    end if;
    update public.treasury_accounts
    set opening_balance = v_amount, opening_on = p_opening_on, updated_at = now()
    where id = v_account.id;
  end loop;
end;
$$;

revoke execute on function public.set_treasury_opening_balances(jsonb, date) from public, anon;
grant execute on function public.set_treasury_opening_balances(jsonb, date) to authenticated;

create or replace function public.record_treasury_external_income(
  p_category text,
  p_description text,
  p_amount numeric,
  p_currency text,
  p_received_on date,
  p_account_id text
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rate numeric(10, 4);
  v_account public.treasury_accounts;
  v_amount_lyd bigint;
  v_id bigint;
  v_method public.payment_method;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if char_length(trim(coalesce(p_category, ''))) not between 2 and 80
     or char_length(trim(coalesce(p_description, ''))) not between 2 and 240
     or p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or p_currency not in ('LYD', 'USD')
     or p_received_on is null then
    raise exception 'تحقق من بيانات إيصال القبض';
  end if;
  if (p_currency = 'LYD' and p_amount <> trunc(p_amount))
     or (p_currency = 'USD' and round(p_amount, 2) <> p_amount) then
    raise exception 'تحقق من دقة المبلغ حسب العملة';
  end if;
  select * into v_account from public.treasury_accounts where id = p_account_id;
  if not found or v_account.currency <> p_currency then
    raise exception 'اختر حساباً بعملة الإيصال';
  end if;
  if p_received_on < v_account.opening_on then raise exception 'تاريخ الإيصال يسبق بداية الحساب'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  v_amount_lyd := case when p_currency = 'LYD' then p_amount::bigint else round(p_amount * v_rate)::bigint end;
  if v_amount_lyd <= 0 then raise exception 'المبلغ أصغر من الحد الذي يمكن تسجيله بالدينار'; end if;
  v_method := case when p_account_id in ('cash_lyd', 'cash_usd') then 'cash'::public.payment_method else 'bank_transfer'::public.payment_method end;

  insert into public.accounting_external_income (
    category, description, amount_original, currency, amount_lyd, exchange_rate_lyd,
    received_on, payment_method, bank_name, created_by, treasury_account_id
  ) values (
    trim(p_category), trim(p_description), p_amount, p_currency, v_amount_lyd,
    v_rate, p_received_on, v_method,
    case when v_method = 'bank_transfer' then v_account.name else null end,
    auth.uid(), p_account_id
  ) returning id into v_id;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_received_on, 'in', p_amount, v_amount_lyd,
    'external_income', v_id::text, trim(p_category) || ' · ' || trim(p_description), auth.uid()
  );
  return v_id;
end;
$$;

revoke execute on function public.record_treasury_external_income(text, text, numeric, text, date, text) from public, anon;
grant execute on function public.record_treasury_external_income(text, text, numeric, text, date, text) to authenticated;

create or replace function public.record_treasury_cash_out_account(
  p_category text,
  p_description text,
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
  v_rate numeric(10, 4);
  v_account public.treasury_accounts;
  v_amount_lyd bigint;
  v_expense_id bigint;
  v_payment_id bigint;
  v_balance numeric(20, 2);
  v_method public.payment_method;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if char_length(trim(coalesce(p_category, ''))) not between 2 and 80
     or char_length(trim(coalesce(p_description, ''))) not between 2 and 240
     or p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or p_currency not in ('LYD', 'USD')
     or p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من بيانات إيصال الصرف';
  end if;
  if (p_currency = 'LYD' and p_amount <> trunc(p_amount))
     or (p_currency = 'USD' and round(p_amount, 2) <> p_amount) then
    raise exception 'تحقق من دقة المبلغ حسب العملة';
  end if;
  select * into v_account from public.treasury_accounts where id = p_account_id for update;
  if not found or v_account.currency <> p_currency then
    raise exception 'اختر حساباً بعملة إيصال الصرف';
  end if;
  if p_paid_on < v_account.opening_on then raise exception 'تاريخ الصرف يسبق بداية الحساب'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  v_amount_lyd := case when p_currency = 'LYD' then p_amount::bigint else round(p_amount * v_rate)::bigint end;
  select v_account.opening_balance
    + coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'in'), 0)
    - coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'out'), 0)
    into v_balance
  from public.treasury_transactions transaction
  where transaction.account_id = p_account_id;
  v_balance := coalesce(v_balance, v_account.opening_balance);
  if v_amount_lyd <= 0 or v_balance < p_amount then raise exception 'الرصيد المتاح في هذا الحساب لا يكفي'; end if;
  v_method := case when p_account_id in ('cash_lyd', 'cash_usd') then 'cash'::public.payment_method else 'bank_transfer'::public.payment_method end;

  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, amount_original, currency,
    exchange_rate_lyd, incurred_on, created_by
  ) values (
    'operating', trim(p_category), trim(p_description), v_amount_lyd, p_amount,
    p_currency, v_rate, p_paid_on, auth.uid()
  ) returning id into v_expense_id;

  insert into public.accounting_expense_payments (
    expense_id, amount_lyd, paid_on, payment_method, bank_name, notes, created_by,
    treasury_account_id
  ) values (
    v_expense_id, v_amount_lyd, p_paid_on, v_method,
    case when v_method = 'bank_transfer' then v_account.name else null end,
    nullif(trim(coalesce(p_notes, '')), ''), auth.uid(), p_account_id
  ) returning id into v_payment_id;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_paid_on, 'out', p_amount, v_amount_lyd,
    'cash_out', v_expense_id::text, trim(p_category) || ' · ' || trim(p_description), auth.uid()
  );
  return v_expense_id;
end;
$$;

revoke execute on function public.record_treasury_cash_out_account(text, text, numeric, text, date, text, text) from public, anon;
grant execute on function public.record_treasury_cash_out_account(text, text, numeric, text, date, text, text) to authenticated;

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
  v_total bigint;
  v_paid_before_system bigint;
  v_paid bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_amount_usd numeric(20, 2);
  v_rate numeric(10, 4);
  v_account public.treasury_accounts;
  v_payment_id bigint;
  v_supplier_id bigint;
  v_invoice_ref text;
  v_balance numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or p_currency not in ('USD', 'LYD')
     or p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من بيانات دفعة المورد';
  end if;
  if (p_currency = 'USD' and round(p_amount, 2) <> p_amount)
     or (p_currency = 'LYD' and p_amount <> trunc(p_amount)) then
    raise exception 'تحقق من دقة المبلغ حسب العملة';
  end if;
  select * into v_account from public.treasury_accounts where id = p_account_id for update;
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

  select total_cost_lyd, paid_before_system_lyd, supplier_id, invoice_ref
    into v_total, v_paid_before_system, v_supplier_id, v_invoice_ref
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid from public.supplier_payments where receipt_id = p_receipt_id;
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
    payment_method, bank_name, notes, created_by, treasury_account_id
  ) values (
    p_receipt_id, v_amount_lyd, v_amount_usd, v_rate, p_paid_on,
    case when p_account_id in ('cash_lyd', 'cash_usd') then 'cash'::public.payment_method else 'bank_transfer'::public.payment_method end,
    case when p_account_id in ('cash_lyd', 'cash_usd') then null else v_account.name end,
    nullif(trim(p_notes), ''), auth.uid(), p_account_id
  ) returning id into v_payment_id;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_paid_on, 'out', p_amount, v_amount_lyd,
    'supplier_payment', v_payment_id::text,
    coalesce(v_invoice_ref, 'فاتورة مورد') || ' · المورد ' || v_supplier_id::text,
    auth.uid()
  );
  return v_payment_id;
end;
$$;

revoke execute on function public.record_supplier_payment_for_account(uuid, numeric, text, date, text, text) from public, anon;
grant execute on function public.record_supplier_payment_for_account(uuid, numeric, text, date, text, text) to authenticated;

create or replace function public.record_accounting_expense_payment_for_account(
  p_expense_id bigint,
  p_amount_lyd bigint,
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
  v_total bigint;
  v_paid bigint;
  v_account public.treasury_accounts;
  v_id bigint;
  v_balance numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select * into v_account from public.treasury_accounts where id = p_account_id for update;
  if not found or v_account.currency <> 'LYD' then raise exception 'اختر حساباً بالدينار لدفع هذا المصروف'; end if;
  if p_paid_on < v_account.opening_on then raise exception 'تاريخ الدفعة يسبق بداية الحساب'; end if;
  select v_account.opening_balance
    + coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'in'), 0)
    - coalesce(sum(transaction.amount_original) filter (where transaction.direction = 'out'), 0)
    into v_balance
  from public.treasury_transactions transaction
  where transaction.account_id = p_account_id;
  v_balance := coalesce(v_balance, v_account.opening_balance);
  if v_balance < p_amount_lyd then raise exception 'الرصيد المتاح في هذا الحساب لا يكفي'; end if;
  if p_amount_lyd <= 0 or p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تحقق من مبلغ وتاريخ الدفعة';
  end if;
  select amount_lyd into v_total from public.accounting_expenses where id = p_expense_id for update;
  if not found then raise exception 'المصروف غير موجود'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid from public.accounting_expense_payments where expense_id = p_expense_id;
  if v_paid + p_amount_lyd > v_total then raise exception 'المبلغ يتجاوز المتبقي من المصروف'; end if;
  insert into public.accounting_expense_payments (
    expense_id, amount_lyd, paid_on, payment_method, bank_name, notes, created_by,
    treasury_account_id
  ) values (
    p_expense_id, p_amount_lyd, p_paid_on,
    case when p_account_id = 'cash_lyd' then 'cash'::public.payment_method else 'bank_transfer'::public.payment_method end,
    case when p_account_id = 'cash_lyd' then null else v_account.name end,
    nullif(trim(p_notes), ''), auth.uid(), p_account_id
  ) returning id into v_id;
  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_paid_on, 'out', p_amount_lyd, p_amount_lyd,
    'expense_payment', v_id::text, 'دفعة مصروف ' || p_expense_id::text, auth.uid()
  );
  return v_id;
end;
$$;

revoke execute on function public.record_accounting_expense_payment_for_account(bigint, bigint, date, text, text) from public, anon;
grant execute on function public.record_accounting_expense_payment_for_account(bigint, bigint, date, text, text) to authenticated;

create or replace function public.record_external_sale(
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
  v_existing public.manual_sales;
  v_account public.treasury_accounts;
  v_item jsonb;
  v_product public.products;
  v_variant public.product_variants;
  v_rate numeric(10, 4);
  v_total numeric(20, 2) := 0;
  v_total_lyd bigint;
  v_unit_price numeric;
  v_line_total numeric(20, 2);
  v_unit_cost_lyd bigint;
  v_quantity integer;
  v_product_id bigint;
  v_variant_id bigint;
  v_variant_name text;
  v_sku text;
  v_sale_id uuid;
  v_method public.payment_method;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_idempotency_key is null or p_source not in ('social_page', 'in_person')
     or p_sale_date is null or p_currency not in ('LYD', 'USD')
     or char_length(coalesce(p_source_name, '')) > 120
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'تحقق من بيانات البيع الخارجي';
  end if;

  select * into v_existing from public.manual_sales where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'total_original', v_existing.total_original, 'currency', v_existing.currency, 'total_lyd', v_existing.total_lyd);
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item(value)
    where coalesce(item.value ->> 'productId', '') !~ '^[1-9][0-9]*$'
       or coalesce(item.value ->> 'quantity', '') !~ '^[1-9][0-9]*$'
       or coalesce(item.value ->> 'unitPrice', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
       or (item.value ->> 'variantId' is not null and item.value ->> 'variantId' !~ '^[1-9][0-9]*$')
  ) then
    raise exception 'بيانات صنف أو كمية أو سعر غير صحيحة';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) item(value)
    group by (item.value ->> 'productId'), coalesce(item.value ->> 'variantId', 'none')
    having count(*) > 1
  ) then
    raise exception 'لا تكرر المنتج أو اللون في عملية البيع';
  end if;

  select * into v_account from public.treasury_accounts where id = p_account_id for update;
  if not found or v_account.currency <> p_currency then raise exception 'اختر حساباً بعملة البيع'; end if;
  if p_sale_date < v_account.opening_on then raise exception 'تاريخ البيع يسبق بداية الحساب'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  perform product.id
  from public.products product
  where product.id in (
    select (item.value ->> 'productId')::bigint
    from jsonb_array_elements(p_items) item(value)
  )
  order by product.id
  for update;
  perform variant.id
  from public.product_variants variant
  where variant.id in (
    select (item.value ->> 'variantId')::bigint
    from jsonb_array_elements(p_items) item(value)
    where item.value ->> 'variantId' is not null
  )
  order by variant.id
  for update;

  for v_item in
    select item.value
    from jsonb_array_elements(p_items) item(value)
    order by (item.value ->> 'productId')::bigint, coalesce(nullif(item.value ->> 'variantId', '')::bigint, 0)
  loop
    v_product_id := (v_item ->> 'productId')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_unit_price := (v_item ->> 'unitPrice')::numeric;
    if v_unit_price <= 0
       or (p_currency = 'LYD' and v_unit_price <> trunc(v_unit_price))
       or (p_currency = 'USD' and round(v_unit_price, 2) <> v_unit_price) then
      raise exception 'أدخل سعر بيع صحيحاً حسب العملة';
    end if;
    v_total := v_total + (v_quantity * v_unit_price);
    select * into v_product from public.products where id = v_product_id and is_active;
    if not found then raise exception 'المنتج غير موجود أو غير متاح للبيع'; end if;
    v_variant_id := nullif(v_item ->> 'variantId', '')::bigint;
    v_variant_name := null;
    v_sku := v_product.sku;
    if v_variant_id is null then
      if v_product.unassigned_stock < v_quantity then
        raise exception 'المخزون غير كافٍ للمنتج %', v_product.name;
      end if;
    else
      select * into v_variant from public.product_variants
      where id = v_variant_id and product_id = v_product_id and is_active;
      if not found then raise exception 'لون المنتج غير متاح'; end if;
      if v_variant.stock < v_quantity then raise exception 'المخزون غير كافٍ للون %', v_variant.color_name; end if;
      v_variant_name := v_variant.color_name;
      v_sku := coalesce(v_variant.sku, v_product.sku);
    end if;

    v_unit_cost_lyd := round(coalesce((
      select cost_usd from public.product_costs where product_id = v_product_id
    ), 0) * v_rate)::bigint;
  end loop;

  v_total_lyd := case when p_currency = 'LYD' then v_total::bigint else round(v_total * v_rate)::bigint end;
  if v_total_lyd <= 0 then raise exception 'إجمالي البيع غير صحيح'; end if;

  insert into public.manual_sales (
    idempotency_key, source, source_name, sale_date, currency, account_id,
    exchange_rate_lyd, total_original, total_lyd, created_by
  ) values (
    p_idempotency_key, p_source, nullif(trim(coalesce(p_source_name, '')), ''),
    p_sale_date, p_currency, p_account_id, v_rate, v_total, v_total_lyd, auth.uid()
  ) on conflict (idempotency_key) do nothing
  returning id into v_sale_id;
  if v_sale_id is null then
    select * into v_existing from public.manual_sales where idempotency_key = p_idempotency_key;
    return jsonb_build_object('id', v_existing.id, 'total_original', v_existing.total_original, 'currency', v_existing.currency, 'total_lyd', v_existing.total_lyd);
  end if;

  perform set_config('app.inventory_source', 'external_sale', true);
  perform set_config('app.inventory_ref', v_sale_id::text, true);
  perform set_config('app.inventory_effective_on', p_sale_date::text, true);
  v_method := case when p_account_id in ('cash_lyd', 'cash_usd') then 'cash'::public.payment_method else 'bank_transfer'::public.payment_method end;

  for v_item in
    select item.value
    from jsonb_array_elements(p_items) item(value)
    order by (item.value ->> 'productId')::bigint, coalesce(nullif(item.value ->> 'variantId', '')::bigint, 0)
  loop
    v_product_id := (v_item ->> 'productId')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_variant_id := nullif(v_item ->> 'variantId', '')::bigint;
    if v_variant_id is null then
      update public.products
      set unassigned_stock = unassigned_stock - v_quantity
      where id = v_product_id and unassigned_stock >= v_quantity;
      if not found then raise exception 'تغير المخزون أثناء تسجيل البيع، أعد المحاولة'; end if;
    else
      update public.product_variants
      set stock = stock - v_quantity
      where id = v_variant_id and product_id = v_product_id and is_active and stock >= v_quantity;
      if not found then raise exception 'تغير مخزون اللون أثناء تسجيل البيع، أعد المحاولة'; end if;
    end if;

    select * into v_product from public.products where id = v_product_id;
    v_variant_name := null;
    v_sku := v_product.sku;
    if v_variant_id is not null then
      select * into v_variant from public.product_variants where id = v_variant_id;
      v_variant_name := v_variant.color_name;
      v_sku := coalesce(v_variant.sku, v_product.sku);
    end if;
    v_unit_price := (v_item ->> 'unitPrice')::numeric(20, 2);
    v_line_total := v_quantity * v_unit_price;
    v_unit_cost_lyd := round(coalesce((
      select cost_usd from public.product_costs where product_id = v_product_id
    ), 0) * v_rate)::bigint;
    insert into public.manual_sale_items (
      sale_id, product_id, variant_id, product_name, variant_name, sku,
      quantity, unit_price, line_total, unit_cost_lyd, cost_total_lyd
    ) values (
      v_sale_id, v_product_id, v_variant_id, v_product.name, v_variant_name, v_sku,
      v_quantity, v_unit_price, v_line_total, v_unit_cost_lyd, v_unit_cost_lyd * v_quantity
    );
  end loop;

  insert into public.treasury_transactions (
    account_id, effective_on, direction, amount_original, amount_lyd,
    source_type, source_ref, notes, created_by
  ) values (
    p_account_id, p_sale_date, 'in', v_total, v_total_lyd,
    'external_sale', v_sale_id::text,
    case when p_source = 'social_page' then 'بيع عبر صفحة تواصل' else 'بيع حضوري' end,
    auth.uid()
  );
  return jsonb_build_object(
    'id', v_sale_id,
    'total_original', v_total,
    'currency', p_currency,
    'total_lyd', v_total_lyd
  );
end;
$$;

revoke execute on function public.record_external_sale(uuid, text, text, date, text, text, jsonb) from public, anon;
grant execute on function public.record_external_sale(uuid, text, text, date, text, text, jsonb) to authenticated;

create or replace function public.admin_external_sales_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'فترة التقرير غير صحيحة'; end if;

  select jsonb_build_object(
    'sales_count', (select count(*) from public.manual_sales where sale_date between p_from and p_to),
    'items_sold', (select coalesce(sum(item.quantity), 0) from public.manual_sale_items item join public.manual_sales sale on sale.id = item.sale_id where sale.sale_date between p_from and p_to),
    'net_sales_lyd', (select coalesce(sum(total_lyd), 0) from public.manual_sales where sale_date between p_from and p_to),
    'cost_lyd', (select coalesce(sum(item.cost_total_lyd), 0) from public.manual_sale_items item join public.manual_sales sale on sale.id = item.sale_id where sale.sale_date between p_from and p_to),
    'by_day', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', to_char(sale_date, 'YYYY-MM-DD'),
        'sales', sale_count,
        'net_sales_lyd', net_sales_lyd,
        'profit_lyd', profit_lyd
      ) order by sale_date), '[]'::jsonb)
      from (
        select sale_cost.sale_date,
          count(*) as sale_count,
          sum(sale_cost.total_lyd) as net_sales_lyd,
          sum(sale_cost.total_lyd - sale_cost.cost_lyd) as profit_lyd
        from (
          select sale.id, sale.sale_date, sale.total_lyd,
            coalesce(sum(item.cost_total_lyd), 0)::bigint as cost_lyd
          from public.manual_sales sale
          left join public.manual_sale_items item on item.sale_id = sale.id
          where sale.sale_date between p_from and p_to
          group by sale.id
        ) sale_cost
        group by sale_cost.sale_date
      ) daily
    ),
    'by_source', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'source', source,
        'sales', sale_count,
        'net_sales_lyd', net_sales_lyd
      ) order by source), '[]'::jsonb)
      from (
        select source, count(*) as sale_count, sum(total_lyd) as net_sales_lyd
        from public.manual_sales
        where sale_date between p_from and p_to
        group by source
      ) sources
    ),
    'top_products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', product_name,
        'quantity', quantity,
        'revenue', revenue_lyd,
        'profit', revenue_lyd - cost_lyd,
        'discount', 0
      ) order by quantity desc), '[]'::jsonb)
      from (
        select
          item.product_name,
          sum(item.quantity) as quantity,
          sum(case when sale.currency = 'LYD' then item.line_total::bigint else round(item.line_total * sale.exchange_rate_lyd)::bigint end) as revenue_lyd,
          sum(item.cost_total_lyd) as cost_lyd
        from public.manual_sale_items item
        join public.manual_sales sale on sale.id = item.sale_id
        where sale.sale_date between p_from and p_to
        group by item.product_name
        order by sum(item.quantity) desc
        limit 10
      ) products
    ),
    'sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', sale.id,
        'date', sale.sale_date,
        'source', sale.source,
        'source_name', sale.source_name,
        'currency', sale.currency,
        'exchange_rate_lyd', sale.exchange_rate_lyd,
        'account_id', sale.account_id,
        'account', account.name,
        'total_original', sale.total_original,
        'total_lyd', sale.total_lyd,
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'product', item.product_name,
            'variant', item.variant_name,
            'sku', item.sku,
            'quantity', item.quantity,
            'unit_price', item.unit_price,
            'line_total', item.line_total,
            'cost_lyd', item.cost_total_lyd
          ) order by item.id), '[]'::jsonb)
          from public.manual_sale_items item
          where item.sale_id = sale.id
        )
      ) order by sale.sale_date desc, sale.created_at desc), '[]'::jsonb)
      from public.manual_sales sale
      join public.treasury_accounts account on account.id = sale.account_id
      where sale.sale_date between p_from and p_to
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.admin_external_sales_report(date, date) from public, anon;
grant execute on function public.admin_external_sales_report(date, date) to authenticated;

notify pgrst, 'reload schema';
