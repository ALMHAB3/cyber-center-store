import "server-only";
import { query, queryOne } from "./db";
import type { PaymentMethod } from "./site";

export async function getAdminOptions() {
  const [categories, brands] = await Promise.all([
    query<{ id: number; name: string; parent_id: number | null }>(
      `SELECT id, name, parent_id FROM public.categories ORDER BY sort_order, id`,
    ),
    query<{ id: number; name: string }>(
      `SELECT id, name FROM public.brands ORDER BY sort_order, id`,
    ),
  ]);
  return { categories, brands };
}

export type AdminReport = {
  orders_count: number;
  cancelled_count: number;
  items_sold: number;
  gross_sales: number;
  product_discounts: number;
  coupon_discounts: number;
  net_sales: number;
  delivery_fees: number;
  cost: number;
  profit: number;
  collected: number;
  by_day: { day: string; orders: number; net_sales: number; profit: number }[];
  by_payment: Partial<Record<PaymentMethod, number>>;
  top_products: { name: string; quantity: number; revenue: number; profit: number; discount: number }[];
};

export async function getAdminReport(fromDate: string, toDate: string): Promise<AdminReport> {
  const row = await queryOne<{ report: AdminReport }>(
    `WITH o AS (
       SELECT * FROM public.orders
       WHERE created_at >= $1::date::timestamptz
         AND created_at < ($2::date + 1)::timestamptz
         AND status <> 'cancelled'
     )
     SELECT jsonb_build_object(
       'orders_count', (SELECT COUNT(*) FROM o),
       'cancelled_count', (SELECT COUNT(*) FROM public.orders
                           WHERE status = 'cancelled'
                             AND created_at >= $1::date::timestamptz
                             AND created_at < ($2::date + 1)::timestamptz),
       'items_sold', (SELECT COALESCE(SUM(oi.quantity), 0) FROM public.order_items oi JOIN o ON o.id = oi.order_id),
       'gross_sales', (SELECT COALESCE(SUM(subtotal), 0) FROM o),
       'product_discounts', (SELECT COALESCE(SUM(product_discount), 0) FROM o),
       'coupon_discounts', (SELECT COALESCE(SUM(coupon_discount), 0) FROM o),
       'net_sales', (SELECT COALESCE(SUM(subtotal - product_discount - coupon_discount), 0) FROM o),
       'delivery_fees', (SELECT COALESCE(SUM(delivery_fee), 0) FROM o),
       'cost', (SELECT COALESCE(SUM(cost_total), 0) FROM o),
       'profit', (SELECT COALESCE(SUM(subtotal - product_discount - coupon_discount - cost_total), 0) FROM o),
       'collected', (SELECT COALESCE(SUM(total), 0) FROM o),
       'by_day', (
         SELECT COALESCE(jsonb_agg(d ORDER BY d ->> 'day'), '[]'::jsonb) FROM (
           SELECT jsonb_build_object(
             'day', to_char(created_at AT TIME ZONE 'Africa/Tripoli', 'YYYY-MM-DD'),
             'orders', COUNT(*),
             'net_sales', SUM(subtotal - product_discount - coupon_discount),
             'profit', SUM(subtotal - product_discount - coupon_discount - cost_total)
           ) d
           FROM o GROUP BY to_char(created_at AT TIME ZONE 'Africa/Tripoli', 'YYYY-MM-DD')
         ) x
       ),
       'by_payment', (
         SELECT COALESCE(jsonb_object_agg(payment_method, cnt), '{}'::jsonb)
         FROM (SELECT payment_method, COUNT(*) cnt FROM o GROUP BY payment_method) x
       ),
       'top_products', (
         SELECT COALESCE(jsonb_agg(t ORDER BY (t ->> 'quantity')::int DESC), '[]'::jsonb) FROM (
           SELECT jsonb_build_object(
             'name', oi.product_name,
             'quantity', SUM(oi.quantity),
             'revenue', SUM(oi.line_total),
             'profit', SUM(oi.line_total - oi.unit_cost * oi.quantity),
             'discount', SUM((oi.unit_price - oi.unit_sale_price) * oi.quantity)
           ) t
           FROM public.order_items oi JOIN o ON o.id = oi.order_id
           GROUP BY oi.product_name
           ORDER BY SUM(oi.quantity) DESC
           LIMIT 10
         ) x
       )
     ) AS report`,
    [fromDate, toDate],
  );

  return (
    row?.report ?? {
      orders_count: 0,
      cancelled_count: 0,
      items_sold: 0,
      gross_sales: 0,
      product_discounts: 0,
      coupon_discounts: 0,
      net_sales: 0,
      delivery_fees: 0,
      cost: 0,
      profit: 0,
      collected: 0,
      by_day: [],
      by_payment: {},
      top_products: [],
    }
  );
}
