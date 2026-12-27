create extension if not exists pg_cron;

update public.accounting_expense_templates
set day_of_month = 1
where expense_type = 'salary'
  and day_of_month <> 1;

alter table public.accounting_expense_templates
  drop constraint if exists accounting_expense_templates_salary_first_day_check;

alter table public.accounting_expense_templates
  add constraint accounting_expense_templates_salary_first_day_check
  check (expense_type <> 'salary' or day_of_month = 1);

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
  where t.expense_type = 'operating'
    and t.is_active
    and t.starts_on <= v_month
    and (t.ends_on is null or t.ends_on >= v_month)
  on conflict (template_id, period_month) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

create or replace function public.generate_monthly_salary_expenses(p_month date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc(
    'month',
    coalesce(p_month, (clock_timestamp() at time zone 'Africa/Tripoli')::date)
  )::date;
  v_inserted integer;
begin
  if p_month is not null and p_month <> v_month then
    raise exception 'يجب أن يكون الشهر المختار في اليوم الأول';
  end if;

  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, incurred_on,
    template_id, period_month, created_by, amount_original, currency, exchange_rate_lyd
  )
  select
    'salary'::public.accounting_expense_type,
    t.category,
    t.title,
    1,
    v_month,
    t.id,
    v_month,
    null,
    t.amount_original,
    'LYD',
    1
  from public.accounting_expense_templates t
  where t.expense_type = 'salary'
    and t.is_active
    and t.day_of_month = 1
    and t.starts_on <= v_month
    and (t.ends_on is null or t.ends_on >= v_month)
  on conflict (template_id, period_month) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.generate_monthly_salary_expenses(date)
  from public, anon, authenticated, service_role;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'voltura-monthly-salaries'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  -- pg_cron runs in GMT; 23:15 GMT is after midnight in Africa/Tripoli.
  perform cron.schedule(
    'voltura-monthly-salaries',
    '15 23 * * *',
    'select public.generate_monthly_salary_expenses(null);'
  );
end;
$$;
