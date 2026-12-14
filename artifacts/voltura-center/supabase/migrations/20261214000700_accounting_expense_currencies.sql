alter table public.accounting_expenses
  add column currency text not null default 'LYD',
  add column amount_original numeric(14, 2) not null default 0,
  add column exchange_rate_lyd numeric(10, 4) not null default 1;

update public.accounting_expenses
set amount_original = amount_lyd,
    currency = 'LYD',
    exchange_rate_lyd = 1;

alter table public.accounting_expense_templates
  add column currency text not null default 'LYD',
  add column amount_original numeric(14, 2) not null default 0,
  add column exchange_rate_lyd numeric(10, 4) not null default 1;

update public.accounting_expense_templates
set amount_original = amount_lyd,
    currency = 'LYD',
    exchange_rate_lyd = 1;

alter table public.accounting_expenses
  add constraint accounting_expenses_currency_check check (currency in ('LYD', 'USD')),
  add constraint accounting_expenses_original_amount_check check (amount_original > 0),
  add constraint accounting_expenses_exchange_rate_check check (exchange_rate_lyd > 0),
  add constraint accounting_expenses_salary_currency_check check (expense_type <> 'salary' or currency = 'LYD');

alter table public.accounting_expense_templates
  add constraint accounting_expense_templates_currency_check check (currency in ('LYD', 'USD')),
  add constraint accounting_expense_templates_original_amount_check check (amount_original > 0),
  add constraint accounting_expense_templates_exchange_rate_check check (exchange_rate_lyd > 0),
  add constraint accounting_expense_templates_salary_currency_check check (expense_type <> 'salary' or currency = 'LYD');

create or replace function public.sync_accounting_expense_currency()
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
    raise exception 'عملة المصروف غير مدعومة';
  end if;
  if new.expense_type = 'salary' and new.currency <> 'LYD' then
    raise exception 'تُسجل الرواتب بالدينار الليبي فقط';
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

  if new.currency = 'USD' then
    new.amount_lyd := round(new.amount_original * new.exchange_rate_lyd)::bigint;
  else
    new.amount_lyd := round(new.amount_original)::bigint;
  end if;
  return new;
end;
$$;

create trigger accounting_expenses_currency_sync
  before insert or update on public.accounting_expenses
  for each row execute function public.sync_accounting_expense_currency();

create trigger accounting_expense_templates_currency_sync
  before insert or update on public.accounting_expense_templates
  for each row execute function public.sync_accounting_expense_currency();

create or replace function public.generate_recurring_accounting_expenses(p_month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_inserted integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_month is null or p_month <> v_month then raise exception 'اختر أول يوم من الشهر'; end if;

  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, incurred_on,
    template_id, period_month, created_by, amount_original, currency, exchange_rate_lyd
  )
  select
    t.expense_type,
    t.category,
    t.title,
    1,
    make_date(
      extract(year from v_month)::integer,
      extract(month from v_month)::integer,
      least(t.day_of_month, extract(day from (v_month + interval '1 month - 1 day'))::integer)
    ),
    t.id,
    v_month,
    auth.uid(),
    t.amount_original,
    t.currency,
    case when t.currency = 'USD' then (select usd_to_lyd from public.store_settings where id = 1) else 1 end
  from public.accounting_expense_templates t
  where t.is_active
    and t.starts_on <= v_month
    and (t.ends_on is null or t.ends_on >= v_month)
  on conflict (template_id, period_month) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

grant execute on function public.generate_recurring_accounting_expenses(date) to authenticated;
