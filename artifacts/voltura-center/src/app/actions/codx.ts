"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import { getAdminMutationClient } from "@/lib/auth";
import { CodxApiError, createCodxParcel, getCodxPriceOptions } from "@/lib/codx-api";

const orderIdSchema = z.string().uuid();
const parcelOptionsSchema = z.object({
  destination: z.string().regex(/^\d+:\d*$/),
  productPrice: z.coerce.number().finite().min(0).max(1_000_000_000),
  deliveryOn: z.enum(["customer", "market", "shipping_prepaid"]),
  transferOn: z.enum(["customer", "market", "prepaid"]),
  recipientNumber: z.string().trim().regex(/^09[1-4]\d{7}$/, "رقم المستلم يجب أن يبدأ بـ 091 أو 092 أو 093 أو 094."),
});

type CodxActionResult = { ok: boolean; message: string; parcelId?: string; uncertain?: boolean };

function errorMessage(error: unknown) {
  return error instanceof CodxApiError ? error.message : "تعذر إكمال الإجراء مع Codx.";
}

function normalizeRecipientNumber(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("218")) digits = digits.slice(3);
  if (/^9[1-4]\d{7}$/.test(digits)) digits = `0${digits}`;
  return digits;
}

async function loadOrderForCodx(supabase: Awaited<ReturnType<typeof getAdminMutationClient>>["supabase"], id: string) {
  return supabase
    .from("orders")
    .select("id,order_number,customer_name,phone,address,city_name,notes,status,tracking_number,payment_method,payment_received_at,total,delivery_fee,order_items(product_name,quantity)")
    .eq("id", id)
    .maybeSingle();
}

export async function getCodxShipmentDraft(orderId: string) {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  if (!parsedId.success) return { ok: false as const, message: "رقم الطلب غير صحيح." };

  const { data: order, error } = await loadOrderForCodx(supabase, parsedId.data);
  if (error || !order) return { ok: false as const, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") {
    return { ok: false as const, message: "أنشئ شحنة Codx بعد تجهيز الطلب." };
  }
  if (order.tracking_number) {
    return { ok: false as const, message: "يوجد رقم تتبع محفوظ لهذا الطلب بالفعل." };
  }
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false as const, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Codx." };
  }

  try {
    const options = await getCodxPriceOptions();
    const quantity = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
    const recipientNumber = normalizeRecipientNumber(order.phone);
    const productPrice = order.payment_method === "cash"
      ? Math.max(0, Math.round(order.total - order.delivery_fee))
      : 0;
    return {
      ok: true as const,
      options,
      draft: {
        orderNumber: order.order_number,
        customerName: order.customer_name,
        recipientNumber,
        address: `${order.city_name}، ${order.address}`,
        description: order.order_items.map((item) => `${item.product_name} × ${item.quantity}`).join("، ").slice(0, 500),
        quantity,
        productPrice,
        notes: order.notes ?? "",
        paymentIsPrepaid: order.payment_method !== "cash",
      },
    };
  } catch (caught) {
    return { ok: false as const, message: errorMessage(caught) };
  }
}

export async function createCodxShipment(orderId: string, formData: FormData): Promise<CodxActionResult> {
  const { current, supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  const parsed = parcelOptionsSchema.safeParse({
    destination: formData.get("destination"),
    productPrice: formData.get("productPrice"),
    deliveryOn: formData.get("deliveryOn"),
    transferOn: formData.get("transferOn"),
    recipientNumber: formData.get("recipientNumber"),
  });
  if (!parsedId.success || !parsed.success) {
    return {
      ok: false,
      message: parsed.success ? "رقم الطلب غير صحيح." : parsed.error.issues[0]?.message ?? "راجع بيانات الشحنة.",
    };
  }

  const { data: order, error } = await loadOrderForCodx(supabase, parsedId.data);
  if (error || !order) return { ok: false, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false, message: "يجب تجهيز الطلب قبل إرساله إلى Codx." };
  if (order.tracking_number) return { ok: false, message: "يوجد رقم تتبع محفوظ لهذا الطلب؛ لن أرسل نسخة مكررة." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Codx." };
  }
  if (order.payment_method !== "cash" && parsed.data.productPrice !== 0) {
    return { ok: false, message: "الطلب المدفوع مسبقاً يجب أن يكون مبلغ تحصيله من Codx صفراً." };
  }

  const [cityIdRaw, subCityIdRaw] = parsed.data.destination.split(":");
  const cityId = Number(cityIdRaw);
  const subCityId = subCityIdRaw ? Number(subCityIdRaw) : null;
  if (!Number.isSafeInteger(cityId) || cityId <= 0 || (subCityId !== null && (!Number.isSafeInteger(subCityId) || subCityId <= 0))) {
    return { ok: false, message: "اختر مدينة أو منطقة صحيحة من قائمة Codx." };
  }
  if (!order.order_items.length) return { ok: false, message: "لا يحتوي الطلب على منتجات لإرسالها." };
  try {
    const codxLocations = await getCodxPriceOptions();
    const selectedLocationExists = codxLocations.some((location) =>
      location.cityId === cityId && location.subCityId === subCityId,
    );
    if (!selectedLocationExists) return { ok: false, message: "تغيرت قائمة مدن Codx؛ أعد تحميل القائمة واختر الوجهة من جديد." };
  } catch (caught) {
    return { ok: false, message: errorMessage(caught) };
  }

  const quantity = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  const description = order.order_items.map((item) => `${item.product_name} × ${item.quantity}`).join("، ").slice(0, 500);
  const recipientNumber = parsed.data.recipientNumber;
  const notes = order.notes?.trim().slice(0, 500) || null;

  const reservation = `CODX_PENDING:${randomUUID()}`;
  const { data: reserved, error: reserveError } = await supabase
    .from("orders")
    .update({ tracking_number: reservation })
    .eq("id", order.id)
    .eq("status", "processing")
    .is("tracking_number", null)
    .select("id")
    .maybeSingle();
  if (reserveError || !reserved) {
    return { ok: false, message: "تعذر حجز الطلب لإرساله، أو أن له رقم تتبع محفوظاً بالفعل." };
  }

  let parcelId: string;
  try {
    parcelId = await createCodxParcel({
      description,
      customerName: order.customer_name,
      quantity,
      recipientNumber,
      productPrice: parsed.data.productPrice,
      address: `${order.city_name}، ${order.address}`,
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
        .update({ tracking_number: null })
        .eq("id", order.id)
        .eq("tracking_number", reservation);
    }
    revalidatePath(`/admin/orders/${order.id}`);
    return {
      ok: false,
      uncertain,
      message: uncertain
        ? `${errorMessage(caught)} رقم الإرسال المحجوز: ${reservation}. لا تعِد الإرسال حتى تتحقق من حساب Codx.`
        : errorMessage(caught),
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from("orders")
    .update({ tracking_number: parcelId })
    .eq("id", order.id)
    .eq("tracking_number", reservation)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return {
      ok: true,
      parcelId,
      message: `أنشأ Codx الشحنة رقم ${parcelId}، لكن تعذر تحديث رقم التتبع المحجوز. لا تعِد الإرسال؛ استبدل الرقم المحجوز يدوياً في خانة التتبع.`,
    };
  }

  let auditFailed = false;
  try {
    await recordAdminAuditEvent({
      action: "ADMIN_ACTION",
      entityType: "codx_parcel",
      entityId: order.id,
      summary: `إنشاء شحنة Codx للطلب ${order.order_number}`,
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
        codx_parcel_id: parcelId,
        city_id: cityId,
        sub_city_id: subCityId,
        product_price: parsed.data.productPrice,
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
      ? `تم إنشاء شحنة Codx وحفظ رقمها ${parcelId}، لكن تعذر تسجيل الحدث في سجل التدقيق.`
      : `تم إنشاء شحنة Codx وحفظ رقمها ${parcelId} في حقل التتبع العام.`,
  };
}
