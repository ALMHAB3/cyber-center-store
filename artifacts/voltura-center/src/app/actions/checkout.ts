"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { clientAddress, isRateLimited, recordFailure } from "@/lib/rate-limit";
import { checkoutSchema, type CheckoutInput } from "@/lib/validation";
import type { CartLine } from "./cart";

type Result = { ok: true; orderId: string; orderNumber: string } | { ok: false; message: string; field?: string };
type CouponCheckResult = { valid: boolean; message: string; discount?: number; code?: string };

/** Creates the order. Prices, stock, coupon and delivery fee are all re-checked inside the database. */
export async function placeOrder(input: CheckoutInput, lines: CartLine[]): Promise<Result> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue.message, field: String(issue.path[0]) };
  }
  const items = lines
    .filter((l) => Number.isInteger(l.productId) && Number.isInteger(l.quantity) && l.quantity > 0)
    .map((l) => ({
      product_id: l.productId,
      variant_id: l.variantId,
      quantity: Math.min(l.quantity, 99),
    }));
  if (!items.length) return { ok: false, message: "السلة فارغة" };

  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order_with_city", {
    p_items: items,
    p_customer_name: d.customerName,
    p_phone: d.phone,
    p_city_id: d.cityId ? Number(d.cityId) : null,
    p_city_name: d.cityName,
    p_address: d.address,
    p_payment_method: d.paymentMethod,
    p_payment_currency: d.paymentCurrency,
    p_notes: d.notes || undefined,
    p_coupon_code: d.couponCode || undefined,
  });

  if (error || !data) {
    if (error?.message.includes("لا يمكن تعديل مبالغ الطلب بعد إنشائه")) {
      return { ok: false, message: "تعذر إنشاء الطلب. أعد تحميل الصفحة وحاول مرة أخرى." };
    }
    // Messages raised inside place_order are written for customers.
    return { ok: false, message: error?.message ?? "تعذّر إنشاء الطلب، حاول مرة أخرى" };
  }
  const order = data as { id: string; order_number: string };
  return { ok: true, orderId: order.id, orderNumber: order.order_number };
}

export async function checkCoupon(code: string, subtotal: number): Promise<CouponCheckResult> {
  const address = await clientAddress();
  const keys = address ? [`ip:${address}`] : [];
  const invalid: CouponCheckResult = { valid: false, message: "كود الخصم غير صالح أو غير متاح." };
  if (await isRateLimited("coupon", keys.map((key) => ({ key, limit: 10 })))) {
    return { valid: false, message: "محاولات كثيرة لرموز الخصم. انتظر 15 دقيقة ثم أعد المحاولة." };
  }

  const normalizedCode = code.trim();
  if (!normalizedCode || normalizedCode.length > 40) {
    await recordFailure("coupon", keys);
    return invalid;
  }
  const service = createServiceRoleClient();
  const { data, error } = await service.rpc("validate_coupon", {
    p_code: normalizedCode,
    p_subtotal: Math.max(0, Math.floor(subtotal)),
  });
  if (error || !data) return { valid: false, message: "تعذّر التحقق من الكود" };
  const result = data as CouponCheckResult;
  if (!result.valid) await recordFailure("coupon", keys);
  return result;
}
