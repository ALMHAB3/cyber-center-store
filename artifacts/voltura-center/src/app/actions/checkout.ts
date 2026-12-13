"use server";

import { queryOne, withTransaction, type Coupon } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkoutSchema, type CheckoutInput } from "@/lib/validation";
import { paymentMethods, site } from "@/lib/site";
import type { CartLine } from "./cart";

type Result = { ok: true; orderId: string; orderNumber: string } | { ok: false; message: string; field?: string };

function computeCouponDiscount(coupon: Pick<Coupon, "type" | "value" | "max_discount">, subtotal: number): number {
  let discount =
    coupon.type === "percent" ? Math.floor((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.max_discount !== null && coupon.max_discount !== undefined) {
    discount = Math.min(discount, coupon.max_discount);
  }
  return Math.max(0, Math.min(discount, subtotal));
}

/** Creates the order inside a PostgreSQL transaction. Prices, stock, coupon and delivery fee are all re-checked on the server. */
export async function placeOrder(input: CheckoutInput, lines: CartLine[]): Promise<Result> {
  if (site.storefrontPaused) {
    return { ok: false, message: "المتجر قيد تحديث بياناته ولا يستقبل الطلبات حالياً" };
  }
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue.message, field: String(issue.path[0]) };
  }

  // Aggregate duplicate lines
  const aggregated = new Map<number, number>();
  for (const l of lines) {
    if (!Number.isInteger(l.productId) || !Number.isInteger(l.quantity) || l.quantity <= 0) continue;
    aggregated.set(l.productId, Math.min(99, (aggregated.get(l.productId) ?? 0) + l.quantity));
  }
  const items = [...aggregated.entries()].sort((a, b) => a[0] - b[0]);
  if (!items.length) return { ok: false, message: "السلة فارغة" };
  if (items.length > 50) return { ok: false, message: "عدد المنتجات في الطلب كبير جداً" };

  const d = parsed.data;
  if (!paymentMethods[d.paymentMethod].enabled) {
    return { ok: false, message: "طريقة الدفع المحددة غير متاحة حالياً" };
  }
  const current = await getCurrentUser();
  const userId = current?.user.id ?? null;

  try {
    const order = await withTransaction(async (client) => {
      const cityRes = await client.query<{ id: number; name: string; delivery_fee: number }>(
        `SELECT id, name, delivery_fee FROM public.cities WHERE id = $1 AND is_active = true LIMIT 1`,
        [d.cityId],
      );
      const city = cityRes.rows[0];
      if (!city) throw new Error("المدينة المختارة غير متاحة للتوصيل");

      let subtotal = 0;
      let saleTotal = 0;
      let costTotal = 0;

      const resolvedItems: {
        productId: number;
        name: string;
        slug: string;
        imagePath: string | null;
        price: number;
        salePrice: number;
        costPrice: number;
        quantity: number;
      }[] = [];

      // Lock products in ascending id order to avoid deadlocks
      for (const [productId, quantity] of items) {
        if (quantity < 1 || quantity > 99) throw new Error("كمية غير صالحة");
        const prodRes = await client.query<{
          id: number;
          name: string;
          slug: string;
          price: number;
          sale_price: number;
          cost_price: number | null;
          stock: number;
          is_active: boolean;
        }>(
          `SELECT id, name, slug, price, sale_price, cost_price, stock, is_active
           FROM public.products WHERE id = $1 FOR UPDATE`,
          [productId],
        );
        const prod = prodRes.rows[0];
        if (!prod || !prod.is_active) throw new Error("أحد المنتجات لم يعد متوفراً");
        if (prod.stock < quantity) {
          throw new Error(`الكمية المطلوبة من "${prod.name}" غير متوفرة (المتوفر: ${prod.stock})`);
        }
        const imgRes = await client.query<{ path: string }>(
          `SELECT path FROM public.product_images WHERE product_id = $1 ORDER BY sort_order ASC, id ASC LIMIT 1`,
          [productId],
        );

        subtotal += prod.price * quantity;
        saleTotal += prod.sale_price * quantity;
        costTotal += (prod.cost_price ?? 0) * quantity;

        resolvedItems.push({
          productId: prod.id,
          name: prod.name,
          slug: prod.slug,
          imagePath: imgRes.rows[0]?.path ?? null,
          price: prod.price,
          salePrice: prod.sale_price,
          costPrice: prod.cost_price ?? 0,
          quantity,
        });
      }

      // Lock coupon if provided
      let couponId: number | null = null;
      let couponCode: string | null = null;
      let couponDiscount = 0;
      const rawCoupon = d.couponCode?.trim().toUpperCase();
      if (rawCoupon) {
        const couponRes = await client.query<Coupon>(
          `SELECT * FROM public.coupons WHERE code = $1 FOR UPDATE`,
          [rawCoupon],
        );
        const c = couponRes.rows[0];
        const now = Date.now();
        if (
          !c ||
          !c.is_active ||
          (c.starts_at && now < new Date(c.starts_at).getTime()) ||
          (c.expires_at && now > new Date(c.expires_at).getTime()) ||
          (c.usage_limit !== null && c.used_count >= c.usage_limit) ||
          saleTotal < c.min_subtotal
        ) {
          throw new Error("كود الخصم غير صالح لهذا الطلب");
        }
        couponId = c.id;
        couponCode = c.code;
        couponDiscount = computeCouponDiscount(c, saleTotal);
        await client.query(`UPDATE public.coupons SET used_count = used_count + 1 WHERE id = $1`, [c.id]);
      }

      const total = saleTotal - couponDiscount + city.delivery_fee;

      const orderRes = await client.query<{ id: string; order_number: string }>(
        `INSERT INTO public.orders (
           user_id, payment_method, customer_name, phone, city_id, city_name, address, notes,
           subtotal, product_discount, coupon_id, coupon_code, coupon_discount, delivery_fee, total, cost_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING id, order_number`,
        [
          userId,
          d.paymentMethod,
          d.customerName.trim(),
          d.phone.trim(),
          city.id,
          city.name,
          d.address.trim(),
          d.notes?.trim() || null,
          subtotal,
          subtotal - saleTotal,
          couponId,
          couponCode,
          couponDiscount,
          city.delivery_fee,
          total,
          costTotal,
        ],
      );
      const created = orderRes.rows[0];

      for (const item of resolvedItems) {
        await client.query(
          `INSERT INTO public.order_items (
             order_id, product_id, product_name, product_slug, image_path,
             unit_price, unit_sale_price, unit_cost, quantity, line_total
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            created.id,
            item.productId,
            item.name,
            item.slug,
            item.imagePath,
            item.price,
            item.salePrice,
            item.costPrice,
            item.quantity,
            item.salePrice * item.quantity,
          ],
        );
        await client.query(
          `UPDATE public.products
           SET stock = stock - $1, sold_count = sold_count + $1, updated_at = now()
           WHERE id = $2`,
          [item.quantity, item.productId],
        );
      }

      if (userId) {
        await client.query(
          `DELETE FROM public.cart_items ci
           USING public.carts c
           WHERE ci.cart_id = c.id AND c.user_id = $1`,
          [userId],
        );
      }

      return created;
    });

    return { ok: true, orderId: order.id, orderNumber: order.order_number };
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذّر إنشاء الطلب، حاول مرة أخرى";
    return { ok: false, message };
  }
}

export async function checkCoupon(code: string, subtotal: number) {
  if (site.storefrontPaused) {
    return { valid: false, message: "المتجر قيد تحديث بياناته ولا يقبل كوبونات حالياً" };
  }
  const cleanCode = code.trim().toUpperCase();
  const safeSubtotal = Math.max(0, Math.floor(subtotal));
  if (!cleanCode) return { valid: false, message: "كود الخصم غير صحيح" };

  const c = await queryOne<Coupon>(`SELECT * FROM public.coupons WHERE code = $1 LIMIT 1`, [cleanCode]);
  if (!c || !c.is_active) {
    return { valid: false, message: "كود الخصم غير صحيح" };
  }
  const now = Date.now();
  if (c.starts_at && now < new Date(c.starts_at).getTime()) {
    return { valid: false, message: "كود الخصم لم يبدأ بعد" };
  }
  if (c.expires_at && now > new Date(c.expires_at).getTime()) {
    return { valid: false, message: "انتهت صلاحية كود الخصم" };
  }
  if (c.usage_limit !== null && c.used_count >= c.usage_limit) {
    return { valid: false, message: "تم استخدام كود الخصم بالكامل" };
  }
  if (safeSubtotal < c.min_subtotal) {
    return { valid: false, message: `الحد الأدنى للطلب لاستخدام هذا الكود ${c.min_subtotal} د.ل` };
  }
  return {
    valid: true,
    code: c.code,
    discount: computeCouponDiscount(c, safeSubtotal),
    message: "تم تطبيق كود الخصم",
  };
}
