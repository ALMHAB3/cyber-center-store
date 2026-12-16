begin;

do $$
begin
  if exists (select 1 from public.orders where status::text = 'cancelled') then
    raise exception 'Remove or resolve cancelled orders before removing this status';
  end if;
end;
$$;

drop trigger if exists orders_guard_update on public.orders;
drop trigger if exists orders_status_change on public.orders;
drop function if exists public.guard_order_update();
drop function if exists public.handle_order_status_change();

alter table public.orders alter column status drop default;

create type public.order_status_v2 as enum (
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'rejected',
  'not_delivered'
);

alter table public.orders
  alter column status type public.order_status_v2
  using status::text::public.order_status_v2;

drop type public.order_status;
alter type public.order_status_v2 rename to order_status;
alter table public.orders alter column status set default 'pending'::public.order_status;

create function public.guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.total, new.subtotal, new.product_discount, new.coupon_discount, new.delivery_fee, new.user_id, new.order_number)
     is distinct from
     (old.total, old.subtotal, old.product_discount, old.coupon_discount, old.delivery_fee, old.user_id, old.order_number) then
    raise exception 'لا يمكن تعديل مبالغ الطلب بعد إنشائه';
  end if;

  if old.status in (
    'rejected'::public.order_status,
    'delivered'::public.order_status,
    'not_delivered'::public.order_status
  ) and new.status is distinct from old.status then
    raise exception 'حالة الطلب نهائية ولا يمكن تغييرها';
  end if;

  if new.status is distinct from old.status then
    if old.status = 'pending'::public.order_status
       and new.status not in (
         'confirmed'::public.order_status,
         'rejected'::public.order_status
       ) then
      raise exception 'اقبل الطلب أو ارفضه أولاً';
    elsif old.status = 'confirmed'::public.order_status
       and new.status <> 'processing'::public.order_status then
      raise exception 'علّم الطلب بأنه تم تجهيزه أولاً';
    elsif old.status = 'processing'::public.order_status
       and new.status <> 'shipped'::public.order_status then
      raise exception 'حدّث الطلب إلى جاري التوصيل أولاً';
    elsif old.status = 'shipped'::public.order_status
       and new.status not in (
         'delivered'::public.order_status,
         'not_delivered'::public.order_status
       ) then
      raise exception 'اختر تم التسليم أو لم يتم التسليم';
    end if;
  end if;

  if new.status = 'rejected'::public.order_status
     and old.status is distinct from new.status then
    if old.status is distinct from 'pending'::public.order_status then
      raise exception 'يمكن رفض الطلب قبل تأكيده فقط';
    end if;
    if char_length(trim(coalesce(new.rejection_reason, ''))) = 0 then
      raise exception 'أدخل سبب رفض الطلب';
    end if;
  elsif new.status <> 'rejected'::public.order_status then
    new.rejection_reason := null;
  end if;

  if old.status = 'rejected'::public.order_status
     and new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'لا يمكن تغيير سبب رفض طلب نهائي';
  end if;

  return new;
end;
$$;

create function public.handle_order_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in (
       'rejected'::public.order_status,
       'not_delivered'::public.order_status
     )
     and old.status not in (
       'rejected'::public.order_status,
       'not_delivered'::public.order_status
     ) then
    update public.product_variants v
    set stock = v.stock + oi.quantity
    from public.order_items oi
    where oi.order_id = new.id
      and oi.variant_id = v.id
      and oi.product_id = v.product_id;

    update public.products p
    set unassigned_stock = p.unassigned_stock + oi.quantity
    from public.order_items oi
    where oi.order_id = new.id
      and oi.product_id = p.id
      and oi.variant_id is null;

    update public.products p
    set sold_count = greatest(0, p.sold_count - totals.quantity)
    from (
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where order_id = new.id
      group by product_id
    ) totals
    where totals.product_id = p.id;

    if new.coupon_id is not null then
      update public.coupons
      set used_count = greatest(0, used_count - 1)
      where id = new.coupon_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_guard_update
  before update on public.orders
  for each row execute function public.guard_order_update();

create trigger orders_status_change
  after update of status on public.orders
  for each row
  when (old.status is distinct from new.status)
  execute function public.handle_order_status_change();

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

drop function if exists public.admin_treasury_report_pre_delivery_filter();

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

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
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

  select coalesce(sum(total), 0)::bigint into v_delivered_sales
  from public.orders
  where status = 'delivered'
    and (updated_at at time zone 'Africa/Tripoli')::date >= v_opening_date;

  select coalesce(sum(amount_lyd), 0)::bigint into v_external_income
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

  select coalesce(sum(greatest(r.total_cost_lyd - r.paid_before_system_lyd - coalesce(p.paid, 0), 0)), 0)::bigint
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

  select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint into v_inventory_cost
  from public.inventory_movements
  where effective_on <= (now() at time zone 'Africa/Tripoli')::date;

  select coalesce(sum(stock::bigint * coalesce(sale_price, 0)), 0)::bigint into v_inventory_retail
  from public.products
  where stock > 0;

  v_cash_balance := v_cash + v_bank + v_delivered_sales + v_external_income - v_supplier_paid - v_expense_paid;
  v_total_assets := v_cash_balance + v_inventory_cost + v_receivables;
  v_total_liabilities := v_opening_supplier_payables + v_other_liabilities + v_supplier_due + v_expense_due;

  return jsonb_build_object(
    'current_rate', v_rate,
    'opening_date', v_opening_date,
    'has_opening_balance', v_opening_found,
    'sales_lyd', v_delivered_sales,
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

revoke execute on function public.admin_report(date, date) from public, anon;
grant execute on function public.admin_report(date, date) to authenticated;

revoke execute on function public.admin_treasury_report() from public, anon;
grant execute on function public.admin_treasury_report() to authenticated;

notify pgrst, 'reload schema';
commit;
