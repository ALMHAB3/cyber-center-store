begin;

alter table public.orders
  add column tracking_provider text
  check (tracking_provider is null or tracking_provider in ('codx', 'vanex'));

comment on column public.orders.tracking_provider is
  'Delivery company associated with the generic tracking_number.';

create or replace function public.order_summary(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'rejection_reason', o.rejection_reason,
    'payment_method', o.payment_method,
    'payment_currency', o.payment_currency,
    'payment_total', o.payment_total,
    'tracking_number', o.tracking_number,
    'tracking_provider', o.tracking_provider,
    'customer_name', o.customer_name,
    'city_name', o.city_name,
    'address', o.address,
    'subtotal', o.subtotal,
    'product_discount', o.product_discount,
    'bundle_discount_lyd', o.bundle_discount_lyd,
    'bundle_discount_usd', o.bundle_discount_usd,
    'coupon_discount', o.coupon_discount,
    'delivery_fee', o.delivery_fee,
    'total', o.total,
    'created_at', o.created_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'slug', oi.product_slug,
        'image', oi.image_path,
        'quantity', oi.quantity,
        'unit_sale_price', oi.unit_sale_price,
        'line_total', oi.line_total,
        'unit_sale_price_usd', oi.unit_sale_price_usd,
        'line_total_usd', oi.line_total_usd
      ) order by oi.id), '[]'::jsonb)
      from public.order_items oi where oi.order_id = o.id
    )
  )
  from public.orders o
  where o.id = p_order_id;
$$;

notify pgrst, 'reload schema';
commit;
