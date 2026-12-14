create table public.accounting_external_income (
  id bigint generated always as identity primary key,
  category text not null check (char_length(trim(category)) between 2 and 80),
  description text not null check (char_length(trim(description)) between 2 and 240),
  amount_original numeric(14, 2) not null check (amount_original > 0),
  currency text not null check (currency in ('LYD', 'USD')),
  amount_lyd bigint not null check (amount_lyd > 0),
  exchange_rate_lyd numeric(10, 4) not null check (exchange_rate_lyd > 0),
  received_on date not null,
  payment_method public.payment_method not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index accounting_external_income_date_idx
  on public.accounting_external_income (received_on desc, id desc);

alter table public.accounting_external_income enable row level security;
create policy "accounting_external_income: admin read" on public.accounting_external_income
  for select to authenticated using ((select public.is_admin()));
create policy "accounting_external_income: admin insert" on public.accounting_external_income
  for insert to authenticated with check ((select public.is_admin()));
grant select, insert on public.accounting_external_income to authenticated;
grant usage, select on sequence public.accounting_external_income_id_seq to authenticated;
revoke all on public.accounting_external_income from anon;

create or replace function public.sync_external_income_currency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_rate numeric(10, 4);
begin
  if new.amount_original is null or new.amount_original <= 0 then
    raise exception 'أدخل مبلغاً أكبر من صفر';
  end if;
  if new.currency not in ('LYD', 'USD') then
    raise exception 'عملة المدخول غير مدعومة';
  end if;

  if tg_op = 'UPDATE'
     and new.amount_original is not distinct from old.amount_original
     and new.currency is not distinct from old.currency then
    new.exchange_rate_lyd := old.exchange_rate_lyd;
  elsif new.currency = 'USD' then
    select usd_to_lyd into v_current_rate
    from public.store_settings
    where id = 1;
    if coalesce(v_current_rate, 0) <= 0 then
      raise exception 'سعر الصرف غير مضبوط';
    end if;
    new.exchange_rate_lyd := v_current_rate;
  else
    new.exchange_rate_lyd := 1;
  end if;

  new.amount_lyd := case
    when new.currency = 'USD' then round(new.amount_original * new.exchange_rate_lyd)::bigint
    else round(new.amount_original)::bigint
  end;
  return new;
end;
$$;

create trigger accounting_external_income_currency_sync
  before insert or update on public.accounting_external_income
  for each row execute function public.sync_external_income_currency();

create trigger accounting_external_income_audit
  after insert or update or delete on public.accounting_external_income
  for each row execute function public.log_accounting_change();

create or replace function public.admin_treasury_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate numeric(10, 4);
  v_opening_date date;
  v_opening_found boolean := false;
  v_cash bigint := 0;
  v_bank bigint := 0;
  v_receivables bigint := 0;
  v_opening_supplier_payables bigint := 0;
  v_other_liabilities bigint := 0;
  v_sales bigint := 0;
  v_delivered_sales bigint := 0;
  v_external_income bigint := 0;
  v_salary_expenses bigint := 0;
  v_operating_expenses bigint := 0;
  v_salary_paid bigint := 0;
  v_expense_paid bigint := 0;
  v_supplier_paid bigint := 0;
  v_supplier_due bigint := 0;
  v_expense_due bigint := 0;
  v_inventory_cost bigint := 0;
  v_inventory_retail bigint := 0;
  v_cash_balance bigint := 0;
  v_total_assets bigint := 0;
  v_total_liabilities bigint := 0;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;

  select usd_to_lyd into v_rate
  from public.store_settings
  where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select as_of_date, cash_lyd, bank_lyd, receivables_lyd, supplier_payables_lyd, other_liabilities_lyd
    into v_opening_date, v_cash, v_bank, v_receivables, v_opening_supplier_payables, v_other_liabilities
  from public.accounting_opening_balances
  where id = 1;
  v_opening_found := found;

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
  v_cash := coalesce(v_cash, 0);
  v_bank := coalesce(v_bank, 0);
  v_receivables := coalesce(v_receivables, 0);
  v_opening_supplier_payables := coalesce(v_opening_supplier_payables, 0);
  v_other_liabilities := coalesce(v_other_liabilities, 0);

  select coalesce(sum(total), 0)::bigint into v_sales
  from public.orders
  where status <> 'cancelled'
    and (created_at at time zone 'Africa/Tripoli')::date >= v_opening_date;

  select coalesce(sum(total), 0)::bigint into v_delivered_sales
  from public.orders
  where status = 'delivered'
    and (updated_at at time zone 'Africa/Tripoli')::date >= v_opening_date;

  select coalesce(sum(amount_lyd), 0)::bigint
  into v_external_income
  from public.accounting_external_income
  where received_on >= v_opening_date;

  select
    coalesce(sum(amount_lyd) filter (where e.expense_type = 'salary'), 0)::bigint,
    coalesce(sum(amount_lyd) filter (where e.expense_type = 'operating'), 0)::bigint
  into v_salary_expenses, v_operating_expenses
  from public.accounting_expenses e
  where e.incurred_on >= v_opening_date;

  select
    coalesce(sum(p.amount_lyd), 0)::bigint,
    coalesce(sum(p.amount_lyd) filter (where e.expense_type = 'salary'), 0)::bigint
  into v_expense_paid, v_salary_paid
  from public.accounting_expense_payments p
  join public.accounting_expenses e on e.id = p.expense_id
  where p.paid_on >= v_opening_date;

  select coalesce(sum(amount_lyd), 0)::bigint into v_supplier_paid
  from public.supplier_payments
  where paid_on >= v_opening_date;

  select coalesce(sum(greatest(r.total_cost_lyd - coalesce(p.paid, 0), 0)), 0)::bigint
    into v_supplier_due
  from public.inventory_receipts r
  left join (
    select receipt_id, sum(amount_lyd) as paid
    from public.supplier_payments
    group by receipt_id
  ) p on p.receipt_id = r.id;

  select coalesce(sum(greatest(e.amount_lyd - coalesce(p.paid, 0), 0)), 0)::bigint
    into v_expense_due
  from public.accounting_expenses e
  left join (
    select expense_id, sum(amount_lyd) as paid
    from public.accounting_expense_payments
    group by expense_id
  ) p on p.expense_id = e.id;

  select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint
    into v_inventory_cost
  from public.inventory_movements
  where effective_on <= (now() at time zone 'Africa/Tripoli')::date;

  select coalesce(sum(stock::bigint * coalesce(sale_price, 0)), 0)::bigint
    into v_inventory_retail
  from public.products
  where stock > 0;

  v_cash_balance := v_cash + v_bank + v_delivered_sales + v_external_income - v_supplier_paid - v_expense_paid;
  v_total_assets := v_cash_balance + v_inventory_cost + v_receivables;
  v_total_liabilities := v_opening_supplier_payables + v_other_liabilities + v_supplier_due + v_expense_due;

  return jsonb_build_object(
    'current_rate', v_rate,
    'opening_date', v_opening_date,
    'has_opening_balance', v_opening_found,
    'sales_lyd', v_sales,
    'delivered_sales_lyd', v_delivered_sales,
    'external_income_lyd', v_external_income,
    'salary_expenses_lyd', v_salary_expenses,
    'operating_expenses_lyd', v_operating_expenses,
    'salary_paid_lyd', v_salary_paid,
    'expense_paid_lyd', v_expense_paid,
    'supplier_paid_lyd', v_supplier_paid,
    'supplier_due_lyd', v_supplier_due,
    'expense_due_lyd', v_expense_due,
    'opening_cash_lyd', v_cash,
    'opening_bank_lyd', v_bank,
    'receivables_lyd', v_receivables,
    'opening_supplier_payables_lyd', v_opening_supplier_payables,
    'other_liabilities_lyd', v_other_liabilities,
    'cash_balance_lyd', v_cash_balance,
    'inventory_cost_lyd', v_inventory_cost,
    'inventory_retail_lyd', v_inventory_retail,
    'total_assets_lyd', v_total_assets,
    'total_liabilities_lyd', v_total_liabilities,
    'net_assets_lyd', v_total_assets - v_total_liabilities
  );
end;
$$;

revoke execute on function public.admin_treasury_report() from public, anon;
grant execute on function public.admin_treasury_report() to authenticated;
