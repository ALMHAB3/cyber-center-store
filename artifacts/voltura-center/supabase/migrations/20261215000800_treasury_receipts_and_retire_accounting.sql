create or replace function public.record_treasury_cash_out(
  p_category text,
  p_description text,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text,
  p_created_by uuid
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

  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, amount_original, currency,
    exchange_rate_lyd, incurred_on, created_by
  ) values (
    'operating', trim(p_category), trim(p_description), 1, p_amount, p_currency,
    1, p_paid_on, p_created_by
  )
  returning id, amount_lyd into v_expense_id, v_amount_lyd;

  insert into public.accounting_expense_payments (
    expense_id, amount_lyd, paid_on, payment_method, notes, created_by
  ) values (
    v_expense_id, v_amount_lyd, p_paid_on, p_payment_method,
    nullif(trim(coalesce(p_notes, '')), ''), p_created_by
  );

  return v_expense_id;
end;
$$;

revoke execute on function public.record_treasury_cash_out(text, text, numeric, text, date, public.payment_method, text, uuid) from public, anon;
grant execute on function public.record_treasury_cash_out(text, text, numeric, text, date, public.payment_method, text, uuid) to authenticated;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'voltura-monthly-salaries'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

revoke all on function public.generate_monthly_salary_expenses(date) from public, anon, authenticated, service_role;
drop function if exists public.generate_monthly_salary_expenses(date);
drop function if exists public.get_monthly_salary_generation_status();

delete from public.accounting_expense_payments;
delete from public.accounting_expenses;
delete from public.accounting_expense_templates;
alter table public.accounting_expenses
  add constraint accounting_expenses_salary_retired_check check (expense_type <> 'salary');
alter table public.accounting_expense_templates
  add constraint accounting_expense_templates_salary_retired_check check (expense_type <> 'salary');
delete from public.supplier_payments;
delete from public.accounting_external_income;
delete from public.accounting_opening_balances;
delete from public.zakat_assessments;
delete from public.accounting_audit_log;

notify pgrst, 'reload schema';
