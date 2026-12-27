alter table public.accounting_opening_balances
  add column if not exists supplier_payables_lyd bigint not null default 0
  check (supplier_payables_lyd >= 0);

create or replace function public.validate_inventory_receipt_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tracking_start date;
begin
  select coalesce(min(effective_on), current_date)
    into v_tracking_start
  from public.inventory_movements
  where source_type = 'opening';

  if new.received_on > current_date then
    raise exception 'تاريخ استلام الشحنة لا يكون في المستقبل';
  end if;
  if new.received_on < v_tracking_start then
    raise exception 'لا يمكن تسجيل شحنة قبل تاريخ بدء تتبع المخزون';
  end if;
  return new;
end;
$$;

create trigger inventory_receipts_validate_date
  before insert or update of received_on on public.inventory_receipts
  for each row execute function public.validate_inventory_receipt_date();

create or replace function public.calculate_zakat_estimate(
  p_assessment_date date,
  p_haul_start_date date,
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
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_assessment_date > current_date then raise exception 'تاريخ التقييم لا يكون في المستقبل'; end if;
  if p_haul_start_date > p_assessment_date then raise exception 'بداية الحول بعد تاريخ التقييم'; end if;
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
  v_haul := p_haul_start_date + 354 <= p_assessment_date;
  v_due := case when v_haul and v_net >= p_nisab_lyd then round(v_net * 0.025)::bigint else 0 end;

  insert into public.zakat_assessments (
    assessment_date, haul_start_date, nisab_lyd, cash_lyd, bank_lyd, receivables_lyd,
    inventory_value_lyd, supplier_payables_lyd, unpaid_expenses_lyd, other_liabilities_lyd,
    net_zakatable_lyd, haul_complete, zakat_due_lyd, created_by
  ) values (
    p_assessment_date, p_haul_start_date, p_nisab_lyd, p_cash_lyd, p_bank_lyd, p_receivables_lyd,
    v_inventory, v_supplier_payables, v_unpaid_expenses, p_other_liabilities_lyd,
    v_net, v_haul, v_due, auth.uid()
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'assessment_date', p_assessment_date,
    'inventory_value_lyd', v_inventory,
    'supplier_payables_lyd', v_supplier_payables,
    'unpaid_expenses_lyd', v_unpaid_expenses,
    'net_zakatable_lyd', v_net,
    'haul_complete', v_haul,
    'zakat_due_lyd', v_due
  );
end;
$$;

create or replace function public.admin_accounting_report(p_from date, p_to date)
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

  with sales as (
    select o.*, coalesce(oc.cost_total, 0) as cost_total
    from public.orders o
    left join public.order_costs oc on oc.order_id = o.id
    where o.created_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
      and o.created_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
      and o.status <> 'cancelled'
  ),
  paid_suppliers as (
    select coalesce(sum(amount_lyd), 0) as total
    from public.supplier_payments
    where paid_on between p_from and p_to
  ),
  paid_expenses as (
    select coalesce(sum(amount_lyd), 0) as total
    from public.accounting_expense_payments
    where paid_on between p_from and p_to
  ),
  inventory as (
    select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint as total
    from public.inventory_movements
    where effective_on <= p_to
  ),
  supplier_due as (
    select coalesce(sum(r.total_cost_lyd - coalesce(p.paid, 0)), 0)::bigint as total
    from public.inventory_receipts r
    left join (
      select receipt_id, sum(amount_lyd) as paid
      from public.supplier_payments
      where paid_on <= p_to
      group by receipt_id
    ) p on p.receipt_id = r.id
    where r.received_on <= p_to
  ),
  expense_due as (
    select coalesce(sum(e.amount_lyd - coalesce(p.paid, 0)), 0)::bigint as total
    from public.accounting_expenses e
    left join (
      select expense_id, sum(amount_lyd) as paid
      from public.accounting_expense_payments
      where paid_on <= p_to
      group by expense_id
    ) p on p.expense_id = e.id
    where e.incurred_on <= p_to
  )
  select jsonb_build_object(
    'sales', (select coalesce(sum(subtotal - product_discount - coupon_discount), 0) from sales),
    'cost_of_goods', (select coalesce(sum(cost_total), 0) from sales),
    'gross_profit', (select coalesce(sum(subtotal - product_discount - coupon_discount - cost_total), 0) from sales),
    'orders', (select count(*) from sales),
    'purchases', (select coalesce(sum(total_cost_lyd), 0) from public.inventory_receipts where received_on between p_from and p_to),
    'expenses', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where incurred_on between p_from and p_to),
    'salaries', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where expense_type = 'salary' and incurred_on between p_from and p_to),
    'operating_expenses', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where expense_type = 'operating' and incurred_on between p_from and p_to),
    'net_profit', (select coalesce(sum(subtotal - product_discount - coupon_discount - cost_total), 0) from sales)
      - (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where incurred_on between p_from and p_to),
    'supplier_payments', (select total from paid_suppliers),
    'expense_payments', (select total from paid_expenses),
    'estimated_sales_collected', (
      select coalesce(sum(total), 0)
      from public.orders
      where status = 'delivered'
        and (updated_at at time zone 'Africa/Tripoli')::date between p_from and p_to
    ),
    'estimated_cash_out', (select total from paid_suppliers) + (select total from paid_expenses),
    'estimated_net_cash_flow', (
      select coalesce(sum(total), 0)
      from public.orders
      where status = 'delivered'
        and (updated_at at time zone 'Africa/Tripoli')::date between p_from and p_to
    ) - (select total from paid_suppliers) - (select total from paid_expenses),
    'inventory_value_current', (select total from inventory),
    'supplier_payables_current', (select total from supplier_due) + coalesce((
      select supplier_payables_lyd
      from public.accounting_opening_balances
      where id = 1 and as_of_date <= p_to
    ), 0),
    'unpaid_expenses_current', (select total from expense_due)
  ) into v_result;
  return v_result;
end;
$$;

grant execute on function public.validate_inventory_receipt_date() to authenticated;
grant execute on function public.calculate_zakat_estimate(date, date, bigint, bigint, bigint, bigint, bigint) to authenticated;
grant execute on function public.admin_accounting_report(date, date) to authenticated;
