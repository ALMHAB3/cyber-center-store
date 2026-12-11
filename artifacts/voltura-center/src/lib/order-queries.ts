import "server-only";
import { query, queryOne } from "./db";
import type { OrderSummary } from "./orders";

type OrderRow = {
  id: string;
  order_number: string;
  status: OrderSummary["status"];
  payment_method: OrderSummary["payment_method"];
  customer_name: string;
  city_name: string;
  address: string;
  subtotal: number;
  product_discount: number;
  coupon_discount: number;
  delivery_fee: number;
  total: number;
  created_at: string;
};

async function attachItems(order: OrderRow | null): Promise<OrderSummary | null> {
  if (!order) return null;
  const items = await query<{
    product_name: string;
    product_slug: string | null;
    image_path: string | null;
    quantity: number;
    unit_sale_price: number;
    line_total: number;
  }>(
    `SELECT product_name, product_slug, image_path, quantity, unit_sale_price, line_total
     FROM public.order_items
     WHERE order_id = $1
     ORDER BY id ASC`,
    [order.id],
  );
  return {
    order_number: order.order_number,
    status: order.status,
    payment_method: order.payment_method,
    customer_name: order.customer_name,
    city_name: order.city_name,
    address: order.address,
    subtotal: order.subtotal,
    product_discount: order.product_discount,
    coupon_discount: order.coupon_discount,
    delivery_fee: order.delivery_fee,
    total: order.total,
    created_at: new Date(order.created_at).toISOString(),
    items: items.map((i) => ({
      name: i.product_name,
      slug: i.product_slug,
      image: i.image_path,
      quantity: i.quantity,
      unit_sale_price: i.unit_sale_price,
      line_total: i.line_total,
    })),
  };
}

export async function getOrderById(id: string): Promise<OrderSummary | null> {
  const row = await queryOne<OrderRow>(
    `SELECT id, order_number, status, payment_method, customer_name, city_name, address,
            subtotal, product_discount, coupon_discount, delivery_fee, total, created_at
     FROM public.orders WHERE id = $1 LIMIT 1`,
    [id],
  );
  return attachItems(row);
}

export async function trackOrder(orderNumber: string, phone: string): Promise<OrderSummary | null> {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return null;
  const last9 = digits.slice(-9);
  const row = await queryOne<OrderRow>(
    `SELECT id, order_number, status, payment_method, customer_name, city_name, address,
            subtotal, product_discount, coupon_discount, delivery_fee, total, created_at
     FROM public.orders
     WHERE upper(order_number) = upper(trim($1))
       AND regexp_replace(phone, '\\D', '', 'g') LIKE '%' || $2
     LIMIT 1`,
    [orderNumber, last9],
  );
  return attachItems(row);
}
