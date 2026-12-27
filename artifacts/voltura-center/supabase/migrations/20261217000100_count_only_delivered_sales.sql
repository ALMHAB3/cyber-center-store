begin;

create or replace function public.admin_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'فترة التقرير غير صحيحة';
  end if;

  with delivered_orders as (
    select ord.*, coalesce(oc.cost_total, 0) as cost_total
    from public.orders ord
    left join public.order_costs oc on oc.order_id = ord.id
    where ord.status = 'delivered'
      and ord.updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
      and ord.updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
  ),
  delivered_items as (
    select i.*, coalesce(ic.unit_cost, 0) as unit_cost
    from public.order_items i
    join delivered_orders o on o.id = i.order_id
    left join public.order_item_costs ic on ic.order_item_id = i.id
  ),
  by_day as (
    select
      (o.updated_at at time zone 'Africa/Tripoli')::date as sale_day,
      count(*) as order_count,
      sum(o.subtotal - o.product_discount - o.coupon_discount) as net_sales,
      sum(o.subtotal - o.product_discount - o.coupon_discount - o.cost_total) as profit
    from delivered_orders o
    group by 1
  )
  select jsonb_build_object(
    'orders_count', (select count(*) from delivered_orders),
    'cancelled_count', (
      select count(*) from public.orders
      where status = 'cancelled'
        and updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
        and updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
    ),
    'rejected_count', (
      select count(*) from public.orders
      where status = 'rejected'
        and updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
        and updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
    ),
    'returned_orders_count', (
      select count(*) from public.orders
      where status = 'not_delivered'
        and updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
        and updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
    ),
    'returned_orders_total', (
      select coalesce(sum(total), 0) from public.orders
      where status = 'not_delivered'
        and updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
        and updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
    ),
    'items_sold', (select coalesce(sum(quantity), 0) from delivered_items),
    'gross_sales', (select coalesce(sum(subtotal), 0) from delivered_orders),
    'product_discounts', (select coalesce(sum(product_discount), 0) from delivered_orders),
    'coupon_discounts', (select coalesce(sum(coupon_discount), 0) from delivered_orders),
    'net_sales', (select coalesce(sum(subtotal - product_discount - coupon_discount), 0) from delivered_orders),
    'delivery_fees', (select coalesce(sum(delivery_fee), 0) from delivered_orders),
    'cost', (select coalesce(sum(cost_total), 0) from delivered_orders),
    'profit', (
      select coalesce(sum(subtotal - product_discount - coupon_discount - cost_total), 0)
      from delivered_orders
    ),
    'collected', (select coalesce(sum(total), 0) from delivered_orders),
    'by_day', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'day', to_char(sale_day, 'YYYY-MM-DD'),
            'orders', order_count,
            'net_sales', net_sales,
            'profit', profit
          ) order by sale_day
        ),
        '[]'::jsonb
      )
      from by_day
    ),
    'by_payment', (
      select coalesce(jsonb_object_agg(payment_method, payment_count), '{}'::jsonb)
      from (
        select payment_method, count(*) as payment_count
        from delivered_orders
        group by payment_method
      ) payment_totals
    ),
    'top_products', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', product_name,
            'quantity', quantity,
            'revenue', revenue,
            'profit', profit,
            'discount', discount
          ) order by quantity desc
        ),
        '[]'::jsonb
      )
      from (
        select
          product_name,
          sum(quantity) as quantity,
          sum(line_total) as revenue,
          sum(line_total - unit_cost * quantity) as profit,
          sum((unit_price - unit_sale_price) * quantity) as discount
        from delivered_items
        group by product_name
        order by sum(quantity) desc
        limit 10
      ) top_products
    )
  ) into v_result;

  return v_result;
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
    where o.status = 'delivered'
      and o.updated_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
      and o.updated_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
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

create or replace function public.product_manager_daily_sales(p_day date)
returns table (orders_count bigint, items_sold bigint, net_sales numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_product_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_day is null then
    raise exception 'اختر تاريخاً صحيحاً';
  end if;

  return query
  select
    count(*)::bigint,
    coalesce((
      select sum(oi.quantity)::bigint
      from public.order_items oi
      join public.orders item_order on item_order.id = oi.order_id
      where item_order.status = 'delivered'
        and (item_order.updated_at at time zone 'Africa/Tripoli')::date = p_day
    ), 0)::bigint,
    coalesce(sum(o.subtotal - o.product_discount - o.coupon_discount), 0)::numeric
  from public.orders o
  where o.status = 'delivered'
    and (o.updated_at at time zone 'Africa/Tripoli')::date = p_day;
end;
$$;

alter function public.admin_treasury_report() rename to admin_treasury_report_pre_delivery_filter;

create function public.admin_treasury_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_report jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  v_report := public.admin_treasury_report_pre_delivery_filter();
  return v_report || jsonb_build_object('sales_lyd', v_report -> 'delivered_sales_lyd');
end;
$$;

revoke execute on function public.admin_report(date, date) from public, anon;
grant execute on function public.admin_report(date, date) to authenticated;

revoke execute on function public.admin_accounting_report(date, date) from public, anon;
grant execute on function public.admin_accounting_report(date, date) to authenticated;

revoke all on function public.product_manager_daily_sales(date) from public, anon;
grant execute on function public.product_manager_daily_sales(date) to authenticated;

revoke execute on function public.admin_treasury_report_pre_delivery_filter() from public, anon, authenticated;
revoke execute on function public.admin_treasury_report() from public, anon;
grant execute on function public.admin_treasury_report() to authenticated;

notify pgrst, 'reload schema';
commit;
