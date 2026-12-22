begin;

create or replace function public.product_manager_daily_sales_with_external(p_day date)
returns table (
  store_orders_count bigint,
  external_sales_count bigint,
  items_sold bigint,
  net_sales numeric
)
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
  with store_sales as (
    select
      count(*)::bigint as store_orders_count,
      coalesce(sum(o.subtotal - o.product_discount - o.coupon_discount), 0)::numeric as net_sales
    from public.orders o
    where o.status = 'delivered'
      and (o.updated_at at time zone 'Africa/Tripoli')::date = p_day
  ),
  store_items as (
    select coalesce(sum(item.quantity), 0)::bigint as items_sold
    from public.order_items item
    join public.orders o on o.id = item.order_id
    where o.status = 'delivered'
      and (o.updated_at at time zone 'Africa/Tripoli')::date = p_day
  ),
  external_sales as (
    select
      count(*)::bigint as external_sales_count,
      coalesce(sum(sale.total_lyd), 0)::numeric as net_sales
    from public.manual_sales sale
    where sale.sale_date = p_day
  ),
  external_items as (
    select coalesce(sum(item.quantity), 0)::bigint as items_sold
    from public.manual_sale_items item
    join public.manual_sales sale on sale.id = item.sale_id
    where sale.sale_date = p_day
  )
  select
    store_sales.store_orders_count,
    external_sales.external_sales_count,
    store_items.items_sold + external_items.items_sold,
    store_sales.net_sales + external_sales.net_sales
  from store_sales
  cross join store_items
  cross join external_sales
  cross join external_items;
end;
$$;

revoke all on function public.product_manager_daily_sales_with_external(date) from public, anon;
grant execute on function public.product_manager_daily_sales_with_external(date) to authenticated;

commit;
