alter table public.zakat_assessments
  add column if not exists haul_end_date date;

-- Keep historical calculations intact: older rows used a 354-day cutoff.
update public.zakat_assessments
set haul_end_date = haul_start_date + 354
where haul_end_date is null;

create or replace function public.fill_legacy_zakat_haul_end_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Keep the existing RPC usable during deployment while the app switches
  -- to calculate_zakat_estimate_hijri().
  if new.haul_end_date is null then
    new.haul_end_date := new.haul_start_date + 354;
  end if;
  return new;
end;
$$;

drop trigger if exists zakat_assessments_fill_legacy_haul_end_date
  on public.zakat_assessments;
create trigger zakat_assessments_fill_legacy_haul_end_date
  before insert on public.zakat_assessments
  for each row execute function public.fill_legacy_zakat_haul_end_date();

alter table public.zakat_assessments
  alter column haul_end_date set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'zakat_assessments_haul_end_date_lunar_year_check'
      and conrelid = 'public.zakat_assessments'::regclass
  ) then
    alter table public.zakat_assessments
      add constraint zakat_assessments_haul_end_date_lunar_year_check
      check (haul_end_date between haul_start_date + 354 and haul_start_date + 355);
  end if;
end;
$$;

create or replace function public.calculate_zakat_estimate_hijri(
  p_assessment_date date,
  p_haul_start_date date,
  p_haul_end_date date,
  p_nisab_lyd bigint,
  p_cash_lyd bigint,
  p_bank_lyd bigint,
  p_receivables_lyd bigint,
  p_other_liabilities_lyd bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inventory bigint;
  v_supplier_payables bigint;
  v_opening_supplier_payables bigint;
  v_unpaid_expenses bigint;
  v_net bigint;
  v_haul boolean;
  v_due bigint;
  v_id bigint;
  v_first_tracking_date date;
  v_today date := (clock_timestamp() at time zone 'Africa/Tripoli')::date;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_assessment_date is null or p_haul_start_date is null or p_haul_end_date is null then
    raise exception 'أدخل تواريخ التقييم والحول';
  end if;
  if p_assessment_date > v_today then raise exception 'تاريخ التقييم لا يكون في المستقبل'; end if;
  if p_haul_start_date > p_assessment_date then raise exception 'بداية الحول بعد تاريخ التقييم'; end if;
  if p_haul_end_date - p_haul_start_date not between 354 and 355 then
    raise exception 'نهاية الحول يجب أن توافق مرور سنة هجرية كاملة';
  end if;
  if p_nisab_lyd <= 0 or p_cash_lyd < 0 or p_bank_lyd < 0 or p_receivables_lyd < 0 or p_other_liabilities_lyd < 0 then
    raise exception 'أدخل النصاب والأرصدة بقيم صحيحة';
  end if;

  select coalesce(min(effective_on), current_date)
    into v_first_tracking_date
  from public.inventory_movements;
  if p_assessment_date < v_first_tracking_date then
    raise exception 'لا تتوفر حركة مخزون موثوقة قبل تاريخ بدء التسجيل';
  end if;

  select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint
    into v_inventory
  from public.inventory_movements
  where effective_on <= p_assessment_date;

  select coalesce(sum(r.total_cost_lyd - coalesce(p.paid, 0)), 0)::bigint
    into v_supplier_payables
  from public.inventory_receipts r
  left join (
    select receipt_id, sum(amount_lyd) filter (where paid_on <= p_assessment_date) as paid
    from public.supplier_payments
    group by receipt_id
  ) p on p.receipt_id = r.id
  where r.received_on <= p_assessment_date;

  select coalesce(supplier_payables_lyd, 0)
    into v_opening_supplier_payables
  from public.accounting_opening_balances
  where id = 1 and as_of_date <= p_assessment_date;
  v_supplier_payables := v_supplier_payables + coalesce(v_opening_supplier_payables, 0);

  select coalesce(sum(e.amount_lyd - coalesce(p.paid, 0)), 0)::bigint
    into v_unpaid_expenses
  from public.accounting_expenses e
  left join (
    select expense_id, sum(amount_lyd) filter (where paid_on <= p_assessment_date) as paid
    from public.accounting_expense_payments
    group by expense_id
  ) p on p.expense_id = e.id
  where e.incurred_on <= p_assessment_date;

  v_net := p_cash_lyd + p_bank_lyd + p_receivables_lyd + v_inventory
    - v_supplier_payables - v_unpaid_expenses - p_other_liabilities_lyd;
  v_haul := p_haul_end_date <= p_assessment_date;
  v_due := case when v_haul and v_net >= p_nisab_lyd then round(v_net * 0.025)::bigint else 0 end;

  insert into public.zakat_assessments (
    assessment_date, haul_start_date, haul_end_date, nisab_lyd, cash_lyd, bank_lyd, receivables_lyd,
    inventory_value_lyd, supplier_payables_lyd, unpaid_expenses_lyd, other_liabilities_lyd,
    net_zakatable_lyd, haul_complete, zakat_due_lyd, created_by
  ) values (
    p_assessment_date, p_haul_start_date, p_haul_end_date, p_nisab_lyd, p_cash_lyd, p_bank_lyd, p_receivables_lyd,
    v_inventory, v_supplier_payables, v_unpaid_expenses, p_other_liabilities_lyd,
    v_net, v_haul, v_due, auth.uid()
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'assessment_date', p_assessment_date,
    'haul_start_date', p_haul_start_date,
    'haul_end_date', p_haul_end_date,
    'inventory_value_lyd', v_inventory,
    'supplier_payables_lyd', v_supplier_payables,
    'unpaid_expenses_lyd', v_unpaid_expenses,
    'net_zakatable_lyd', v_net,
    'haul_complete', v_haul,
    'zakat_due_lyd', v_due
  );
end;
$$;

revoke all on function public.calculate_zakat_estimate_hijri(date, date, date, bigint, bigint, bigint, bigint, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.calculate_zakat_estimate_hijri(date, date, date, bigint, bigint, bigint, bigint, bigint)
  to authenticated;

comment on column public.zakat_assessments.haul_end_date is
  'Gregorian equivalent of the Hijri anniversary; legacy assessments retain their original 354-day cutoff.';

notify pgrst, 'reload schema';
