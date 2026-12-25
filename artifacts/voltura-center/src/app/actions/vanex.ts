"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import { getAdminMutationClient } from "@/lib/auth";
import { createVanexShipment, getVanexCities, VanexApiError } from "@/lib/vanex-api";
import { vanexDescription } from "@/lib/vanex-shipping-core";

const orderIdSchema = z.string().uuid();
const formSchema = z.object({
  cityId: z.coerce.number().int().positive(),
  locationId: z.preprocess((value) => value === "" || value === null ? null : value, z.coerce.number().int().positive().nullable()),
  phone: z.string().trim().min(9).max(24),
  deliveryPaidBy: z.enum(["customer", "market", "half"]),
  commissionPaidBy: z.enum(["customer", "market"]),
  extraSizePaidBy: z.enum(["customer", "market"]),
  lengthCm: z.coerce.number().int().min(1).max(300),
  widthCm: z.coerce.number().int().min(1).max(300),
  heightCm: z.coerce.number().int().min(1).max(300),
  notes: z.string().trim().max(500),
});

type OrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  address: string;
  status: string;
  tracking_number: string | null;
  payment_method: string;
  payment_currency: "LYD" | "USD";
  payment_total: number;
  payment_received_at: string | null;
  total: number;
  delivery_fee: number;
  order_items: { quantity: number }[];
};

async function loadOrder(supabase: Awaited<ReturnType<typeof getAdminMutationClient>>["supabase"], id: string) {
  return supabase
    .from("orders")
    .select("id,order_number,customer_name,phone,address,status,tracking_number,payment_method,payment_currency,payment_total,payment_received_at,total,delivery_fee,order_items(quantity)")
    .eq("id", id)
    .maybeSingle();
}

function orderProductPrice(order: OrderRow) {
  if (order.payment_method !== "cash") return 0;
  if (order.payment_currency === "USD") return order.payment_total;
  return Math.max(0, Math.round(order.total - order.delivery_fee));
}

function actionError(error: unknown) {
  return error instanceof VanexApiError ? error.message : "تعذر إكمال الإجراء مع فانكس.";
}

export async function getVanexShipmentDraft(orderId: string) {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  if (!parsedId.success) return { ok: false as const, message: "رقم الطلب غير صحيح." };

  const { data, error } = await loadOrder(supabase, parsedId.data);
  const order = data as OrderRow | null;
  if (error || !order) return { ok: false as const, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false as const, message: "أنشئ شحنة فانكس بعد تجهيز الطلب." };
  if (order.tracking_number) return { ok: false as const, message: "يوجد رقم تتبع محفوظ لهذا الطلب بالفعل." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false as const, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة فانكس." };
  }

  try {
    const cities = await getVanexCities();
    return {
      ok: true as const,
      cities,
      draft: {
        orderNumber: order.order_number,
        customerName: order.customer_name,
        recipientNumber: order.phone,
        address: order.address,
        cityName: "",
        quantity: order.order_items.reduce((sum, item) => sum + item.quantity, 0),
        description: vanexDescription(order.order_number),
        productPrice: orderProductPrice(order),
        currency: order.payment_currency,
        prepaid: order.payment_method !== "cash",
      },
    };
  } catch (caught) {
    return { ok: false as const, message: actionError(caught) };
  }
}

export async function createVanexShipmentForOrder(orderId: string, formData: FormData) {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  const parsed = formSchema.safeParse({
    cityId: formData.get("cityId"),
    locationId: formData.get("locationId"),
    phone: formData.get("phone"),
    deliveryPaidBy: formData.get("deliveryPaidBy"),
    commissionPaidBy: formData.get("commissionPaidBy"),
    extraSizePaidBy: formData.get("extraSizePaidBy"),
    lengthCm: formData.get("lengthCm"),
    widthCm: formData.get("widthCm"),
    heightCm: formData.get("heightCm"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsedId.success || !parsed.success) {
    return {
      ok: false,
      message: parsed.success ? "رقم الطلب غير صحيح." : parsed.error.issues[0]?.message ?? "راجع بيانات الشحنة.",
    };
  }

  const { data, error } = await loadOrder(supabase, parsedId.data);
  const order = data as OrderRow | null;
  if (error || !order) return { ok: false, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false, message: "يجب تجهيز الطلب قبل إرساله إلى فانكس." };
  if (order.tracking_number) return { ok: false, message: "يوجد رقم تتبع محفوظ لهذا الطلب؛ لن أرسل شحنة مكررة." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة فانكس." };
  }
  if (!order.order_items.length) return { ok: false, message: "لا يحتوي الطلب على منتجات لإرسالها." };

  const productPrice = orderProductPrice(order);
  if (!Number.isFinite(productPrice) || productPrice < 0) {
    return { ok: false, message: "تعذر حساب المبلغ المطلوب من سجل الطلب." };
  }

  let cities;
  try {
    cities = await getVanexCities();
  } catch (caught) {
    return { ok: false, message: actionError(caught) };
  }
  const city = cities.find((candidate) => candidate.id === parsed.data.cityId);
  if (!city || (parsed.data.locationId !== null && !city.locations.some((location) => location.id === parsed.data.locationId))) {
    return { ok: false, message: "تغيرت قائمة مدن فانكس؛ أعد تحميل القائمة واختر الوجهة من جديد." };
  }

  const quantity = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  const reservation = `VANEX_PENDING:${randomUUID()}`;
  const { data: reserved, error: reserveError } = await supabase.from("orders")
    .update({ tracking_number: reservation, tracking_provider: "vanex" })
    .eq("id", order.id)
    .eq("status", "processing")
    .is("tracking_number", null)
    .select("id")
    .maybeSingle();
  if (reserveError || !reserved) {
    return {
      ok: false,
      message: reserveError
        ? "تعذر حفظ ربط فانكس. قد تحتاج قاعدة البيانات إلى تطبيق تحديث الربط أولاً."
        : "تعذر حجز الطلب لإرساله، أو أن له رقم تتبع محفوظاً بالفعل.",
    };
  }

  let packageCode: string;
  try {
    packageCode = await createVanexShipment({
      orderNumber: order.order_number,
      recipientName: order.customer_name,
      phone: parsed.data.phone,
      cityId: city.id,
      locationId: parsed.data.locationId,
      address: order.address,
      quantity,
      goodsAmountLyd: order.payment_currency === "LYD" ? productPrice : 0,
      goodsAmountUsd: order.payment_currency === "USD" ? productPrice : 0,
      currency: order.payment_currency,
      cashOnDelivery: order.payment_method === "cash",
      deliveryPaidBy: parsed.data.deliveryPaidBy,
      commissionPaidBy: order.payment_method === "cash" ? parsed.data.commissionPaidBy : "market",
      extraSizePaidBy: order.payment_method === "cash" ? parsed.data.extraSizePaidBy : "market",
      lengthCm: parsed.data.lengthCm,
      widthCm: parsed.data.widthCm,
      heightCm: parsed.data.heightCm,
      notes: parsed.data.notes,
    });
  } catch (caught) {
    const uncertain = caught instanceof VanexApiError && caught.outcomeUncertain;
    if (!uncertain) {
      await supabase.from("orders")
        .update({ tracking_number: null, tracking_provider: null })
        .eq("id", order.id)
        .eq("tracking_number", reservation);
    }
    revalidatePath(`/admin/orders/${order.id}`);
    return {
      ok: false,
      uncertain,
      message: uncertain
        ? `${actionError(caught)} لا تعِد الإرسال قبل التحقق من لوحة فانكس. رقم الحجز: ${reservation}.`
        : actionError(caught),
    };
  }

  const { data: updated, error: updateError } = await supabase.from("orders")
    .update({ tracking_number: packageCode, tracking_provider: "vanex" })
    .eq("id", order.id)
    .eq("tracking_number", reservation)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return {
      ok: true,
      packageCode,
      message: `أنشأت فانكس الشحنة ${packageCode} لكن تعذر حفظ الرمز. لا تعِد الإرسال؛ سجّل الرمز يدوياً في خانة التتبع.`,
    };
  }

  let auditFailed = false;
  try {
    await recordAdminAuditEvent({
      action: "ADMIN_ACTION",
      entityType: "vanex_shipment",
      entityId: order.id,
      summary: `إنشاء شحنة فانكس للطلب ${order.order_number}`,
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
        vanex_package_code: packageCode,
        city_id: city.id,
        location_id: parsed.data.locationId,
        payment_currency: order.payment_currency,
        product_price: productPrice,
      },
    });
  } catch {
    auditFailed = true;
  }

  revalidatePath(`/admin/orders/${order.id}`);
  revalidatePath("/admin/orders");
  revalidatePath(`/order/${order.id}`);
  return {
    ok: true,
    packageCode,
    message: auditFailed
      ? `أنشأت فانكس الشحنة ${packageCode} وحُفظ رمزها، لكن تعذر تسجيل الحدث في سجل التدقيق.`
      : `أنشأت فانكس الشحنة ${packageCode} وحُفظ رمزها في الطلب.`,
  };
}
