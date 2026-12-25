import type { OrderStatus, PaymentMethod } from "./site";
import type { Currency } from "./currency";

export type OrderSummary = {
  order_number: string;
  status: OrderStatus;
  rejection_reason?: string | null;
  payment_method: PaymentMethod;
  payment_currency: Currency;
  payment_total: number;
  tracking_number?: string | null;
  tracking_provider?: string | null;
  customer_name: string;
  city_name: string;
  address: string;
  subtotal: number;
  product_discount: number;
  bundle_discount_lyd?: number;
  bundle_discount_usd?: number;
  coupon_discount: number;
  delivery_fee: number;
  total: number;
  created_at: string;
  items: {
    name: string;
    slug: string | null;
    image: string | null;
    quantity: number;
    unit_sale_price: number;
    line_total: number;
    unit_sale_price_usd: number | null;
    line_total_usd: number | null;
  }[];
};

export const statusFlow: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered"];
