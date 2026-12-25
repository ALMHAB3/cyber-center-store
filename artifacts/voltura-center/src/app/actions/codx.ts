"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import { getAdminMutationClient } from "@/lib/auth";
import { CodxApiError, createCodxParcel, getCodxCityOptions } from "@/lib/codx-api";

const orderIdSchema = z.string().uuid();
const parcelFormSchema = z.object({
  destination: z.string().regex(/^\d+:\d*$/),
  recipientNumber: z.string().trim().min(9).max(24),
  deliveryOn: z.enum(["customer", "market", "shipping_prepaid"]),
  transferOn: z.enum(["customer", "market", "prepaid"]),
  notes: z.string().trim().max(500),
});

type CodxActionResult = { ok: boolean; message: string; parcelId?: string; uncertain?: boolean };

function actionError(error: unknown) {
  return error instanceof CodxApiError ? error.message : "تعذر إكمال الإجراء مع Codx.";
}

async function loadOrder(supabase: Awaited<ReturnType<typeof getAdminMutationClient>>["supabase"], id: string) {
  return supabase
    .from("orders")
    .select("id,order_number,customer_name,phone,address,notes,status,tracking_number,payment_method,payment_currency,payment_total,payment_received_at,total,delivery_fee,order_items(quantity)")
    .eq("id", id)
    .maybeSingle();
}

function orderProductPrice(order: NonNullable<Awaited<ReturnType<typeof loadOrder>>["data"]>) {
  if (order.payment_method !== "cash") return 0;
  if (order.payment_currency === "USD") return order.payment_total;
  return Math.max(0, Math.round(order.total - order.delivery_fee));
}

function isUsdCash(order: NonNullable<Awaited<ReturnType<typeof loadOrder>>["data"]>) {
  return order.payment_method === "cash" && order.payment_currency === "USD";
}

export async function getCodxShipmentDraft(orderId: string) {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  if (!parsedId.success) return { ok: false as const, message: "رقم الطلب غير صحيح." };

  const { data: order, error } = await loadOrder(supabase, parsedId.data);
  if (error || !order) return { ok: false as const, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false as const, message: "أنشئ شحنة Codx بعد تجهيز الطلب." };
  if (order.tracking_number) return { ok: false as const, message: "يوجد رقم تتبع محفوظ لهذا الطلب بالفعل." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false as const, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Codx." };
  }

  try {
    const cities = await getCodxCityOptions();
    return {
      ok: true as const,
      cities,
      draft: {
        orderNumber: order.order_number,
        customerName: order.customer_name,
        recipientNumber: order.phone,
        address: order.address,
        quantity: order.order_items.reduce((sum, item) => sum + item.quantity, 0),
        description: `طلب ${order.order_number} - أصناف إلكترونية`,
        productPrice: orderProductPrice(order),
        currency: order.payment_currency,
        usdCash: isUsdCash(order),
        prepaid: order.payment_method !== "cash",
        notes: order.notes ?? "",
      },
    };
  } catch (caught) {
    return { ok: false as const, message: actionError(caught) };
  }
}

export async function createCodxShipment(orderId: string, formData: FormData): Promise<CodxActionResult> {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  const parsed = parcelFormSchema.safeParse({
    destination: formData.get("destination"),
    recipientNumber: formData.get("recipientNumber"),
    deliveryOn: formData.get("deliveryOn"),
    transferOn: formData.get("transferOn"),
    notes: formData.get("notes") ?? "",
  });
  if (!parsedId.success || !parsed.success) {
    return {
      ok: false,
      message: parsed.success ? "رقم الطلب غير صحيح." : parsed.error.issues[0]?.message ?? "راجع بيانات الشحنة.",
    };
  }

  const { data: order, error } = await loadOrder(supabase, parsedId.data);
  if (error || !order) return { ok: false, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false, message: "يجب تجهيز الطلب قبل إرساله إلى Codx." };
  if (order.tracking_number) return { ok: false, message: "يوجد رقم تتبع محفوظ لهذا الطلب؛ لن أرسل شحنة مكررة." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Codx." };
  }
  if (!order.order_items.length) return { ok: false, message: "لا يحتوي الطلب على منتجات لإرسالها." };

  const productPrice = orderProductPrice(order);
  if (!Number.isFinite(productPrice) || productPrice < 0) {
    return { ok: false, message: "تعذر حساب المبلغ المطلوب من سجل الطلب." };
  }
  if (order.payment_method !== "cash" && parsed.data.transferOn !== "prepaid") {
    return { ok: false, message: "يجب تسجيل التحويل المدفوع مسبقاً على أنه prepaid." };
  }

  const [cityIdRaw, subCityIdRaw] = parsed.data.destination.split(":");
  const cityId = Number(cityIdRaw);
  const subCityId = subCityIdRaw ? Number(subCityIdRaw) : null;
  if (!Number.isSafeInteger(cityId) || cityId <= 0 || (subCityId !== null && (!Number.isSafeInteger(subCityId) || subCityId <= 0))) {
    return { ok: false, message: "اختر مدينة أو منطقة صحيحة من قائمة Codx." };
  }

  try {
    const cities = await getCodxCityOptions();
    if (!cities.some((city) => city.cityId === cityId && city.subCityId === subCityId)) {
      return { ok: false, message: "تغيرت قائمة مدن Codx؛ أعد تحميل القائمة واختر الوجهة من جديد." };
    }
  } catch (caught) {
    return { ok: false, message: actionError(caught) };
  }

  const quantity = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  const reservation = `CODX_PENDING:${randomUUID()}`;
  const { data: reserved, error: reserveError } = await supabase.from("orders")
    .update({ tracking_number: reservation, tracking_provider: "codx" })
    .eq("id", order.id)
    .eq("status", "processing")
    .is("tracking_number", null)
    .select("id")
    .maybeSingle();
  if (reserveError || !reserved) {
    return { ok: false, message: "تعذر حجز الطلب لإرساله، أو أن له رقم تتبع محفوظاً بالفعل." };
  }

  const dollarClearanceNote = "تخليص دولار";
  const existingNotes = parsed.data.notes.replaceAll(dollarClearanceNote, "").trim();
  const notes = isUsdCash(order)
    ? [existingNotes.slice(0, 480), dollarClearanceNote].filter(Boolean).join(" | ")
    : existingNotes.slice(0, 500);

  let parcelId: string;
  try {
    parcelId = await createCodxParcel({
      description: `طلب ${order.order_number} - أصناف إلكترونية`,
      customerName: order.customer_name,
      quantity,
      recipientNumber: parsed.data.recipientNumber,
      productPrice,
      address: order.address,
      deliveryOn: parsed.data.deliveryOn,
      cityId,
      subCityId,
      notes,
      transferOn: parsed.data.transferOn,
    });
  } catch (caught) {
    const uncertain = caught instanceof CodxApiError && caught.outcomeUncertain;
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
        ? `${actionError(caught)} رقم الحجز: ${reservation}. تحقق من Codx قبل إعادة الإرسال.`
        : actionError(caught),
    };
  }

  const { data: updated, error: updateError } = await supabase.from("orders")
    .update({ tracking_number: parcelId, tracking_provider: "codx" })
    .eq("id", order.id)
    .eq("tracking_number", reservation)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return {
      ok: true,
      parcelId,
      message: `أنشأ Codx الشحنة ${parcelId}، لكن تعذر حفظ رقمها. لا تعِد الإرسال؛ أدخل الرقم يدوياً في خانة التتبع.`,
    };
  }

  let auditFailed = false;
  try {
    await recordAdminAuditEvent({
      action: "ADMIN_ACTION",
      entityType: "codx_shipment",
      entityId: order.id,
      summary: `إنشاء شحنة Codx للطلب ${order.order_number}`,
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
        codx_parcel_id: parcelId,
        city_id: cityId,
        sub_city_id: subCityId,
        payment_currency: order.payment_currency,
        product_price: productPrice,
        notes,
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
    parcelId,
    message: auditFailed
      ? `أنشأ Codx الشحنة ${parcelId} وحُفظ رقمها، لكن تعذر تسجيل الحدث في سجل التدقيق.`
      : `أنشأ Codx الشحنة ${parcelId} وحُفظ رقمها في خانة التتبع العامة.`,
  };
}
