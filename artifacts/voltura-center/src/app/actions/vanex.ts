"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import { getAdminMutationClient } from "@/lib/auth";
import { getVanexLocationOptions, VanexApiError, createVanexPackage } from "@/lib/vanex-api";

const orderIdSchema = z.string().uuid();
const shipmentFormSchema = z.object({
  destination: z.string().regex(/^\d+:\d*$/),
  recipientPhone: z.string().trim().min(5).max(40),
  paidBy: z.enum(["customer", "market", "half"]),
  commissionBy: z.enum(["customer", "market"]),
  extraSizeBy: z.enum(["customer", "market"]),
  length: z.coerce.number().int().min(1).max(500),
  width: z.coerce.number().int().min(1).max(500),
  height: z.coerce.number().int().min(1).max(500),
  mapUrl: z.union([z.literal(""), z.string().url().max(500)]),
  stickerNotes: z.string().trim().max(34),
});

type VanexActionResult = { ok: boolean; message: string; packageCode?: string; uncertain?: boolean };

function errorMessage(error: unknown) {
  return error instanceof VanexApiError ? error.message : "تعذر إكمال الإجراء مع Vanex.";
}

async function loadOrder(supabase: Awaited<ReturnType<typeof getAdminMutationClient>>["supabase"], id: string) {
  return supabase
    .from("orders")
    .select("id,order_number,customer_name,phone,address,city_name,notes,status,tracking_number,payment_method,payment_currency,payment_total,payment_exchange_rate_lyd,payment_received_at,total,delivery_fee,order_items(quantity)")
    .eq("id", id)
    .maybeSingle();
}

export async function getVanexShipmentDraft(orderId: string) {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  if (!parsedId.success) return { ok: false as const, message: "رقم الطلب غير صحيح." };

  const { data: order, error } = await loadOrder(supabase, parsedId.data);
  if (error || !order) return { ok: false as const, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false as const, message: "أنشئ شحنة Vanex بعد تجهيز الطلب." };
  if (order.tracking_number) return { ok: false as const, message: "يوجد رقم تتبع محفوظ لهذا الطلب بالفعل." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false as const, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Vanex." };
  }

  try {
    const locations = await getVanexLocationOptions();
    return {
      ok: true as const,
      locations,
      draft: {
        orderNumber: order.order_number,
        customerName: order.customer_name,
        recipientPhone: order.phone,
        address: order.address,
        quantity: order.order_items.reduce((sum, item) => sum + item.quantity, 0),
        description: `طلب ${order.order_number} - أصناف إلكترونية`,
        goodsPrice: order.payment_method === "cash"
          ? Math.max(0, Math.round((order.total - order.delivery_fee) * 4) / 4)
          : 0,
        paymentCurrency: order.payment_currency,
        foreignTotalAmount: order.payment_method === "cash" && order.payment_currency === "USD"
          ? order.payment_total
          : null,
        prepaid: order.payment_method !== "cash",
        notes: order.notes ?? "",
      },
    };
  } catch (caught) {
    return { ok: false as const, message: errorMessage(caught) };
  }
}

export async function createVanexShipment(orderId: string, formData: FormData): Promise<VanexActionResult> {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const parsedId = orderIdSchema.safeParse(orderId);
  const parsed = shipmentFormSchema.safeParse({
    destination: formData.get("destination"),
    recipientPhone: formData.get("recipientPhone"),
    paidBy: formData.get("paidBy"),
    commissionBy: formData.get("commissionBy"),
    extraSizeBy: formData.get("extraSizeBy"),
    length: formData.get("length"),
    width: formData.get("width"),
    height: formData.get("height"),
    mapUrl: formData.get("mapUrl") ?? "",
    stickerNotes: formData.get("stickerNotes") ?? "",
  });
  if (!parsedId.success || !parsed.success) {
    return {
      ok: false,
      message: parsed.success ? "رقم الطلب غير صحيح." : parsed.error.issues[0]?.message ?? "راجع بيانات الشحنة.",
    };
  }

  const { data: order, error } = await loadOrder(supabase, parsedId.data);
  if (error || !order) return { ok: false, message: "تعذر العثور على الطلب." };
  if (order.status !== "processing") return { ok: false, message: "يجب تجهيز الطلب قبل إرساله إلى Vanex." };
  if (order.tracking_number) return { ok: false, message: "يوجد رقم تتبع محفوظ لهذا الطلب؛ لن أرسل شحنة مكررة." };
  if (order.payment_method !== "cash" && !order.payment_received_at) {
    return { ok: false, message: "أكّد استلام التحويل أولاً قبل إنشاء شحنة Vanex." };
  }
  if (!order.order_items.length) return { ok: false, message: "لا يحتوي الطلب على منتجات لإرسالها." };

  const goodsPrice = order.payment_method === "cash"
    ? Math.max(0, Math.round((order.total - order.delivery_fee) * 4) / 4)
    : 0;
  const foreignTotalAmount = order.payment_method === "cash" && order.payment_currency === "USD"
    ? order.payment_total
    : null;
  if (foreignTotalAmount !== null && (!Number.isFinite(foreignTotalAmount) || foreignTotalAmount <= 0)) {
    return { ok: false, message: "تعذر حساب مبلغ الطلب بالدولار من سجل الطلب." };
  }

  const [cityIdRaw, areaIdRaw] = parsed.data.destination.split(":");
  const cityId = Number(cityIdRaw);
  const areaId = areaIdRaw ? Number(areaIdRaw) : null;
  if (!Number.isSafeInteger(cityId) || cityId <= 0 || (areaId !== null && (!Number.isSafeInteger(areaId) || areaId <= 0))) {
    return { ok: false, message: "اختر مدينة أو منطقة صحيحة من قائمة Vanex." };
  }
  try {
    const locations = await getVanexLocationOptions();
    if (!locations.some((location) => location.cityId === cityId && location.areaId === areaId)) {
      return { ok: false, message: "تغيرت قائمة مدن Vanex؛ أعد تحميل القائمة واختر الوجهة من جديد." };
    }
  } catch (caught) {
    return { ok: false, message: errorMessage(caught) };
  }

  const quantity = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  const reservation = `VANEX_PENDING:${randomUUID()}`;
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

  let packageCode: string;
  try {
    packageCode = await createVanexPackage({
      receiverName: order.customer_name,
      phone: parsed.data.recipientPhone,
      cityId,
      areaId,
      address: order.address,
      orderNumber: order.order_number,
      quantity,
      goodsPrice,
      currencyTypeId: foreignTotalAmount !== null ? 2 : null,
      foreignTotalAmount,
      paidBy: parsed.data.paidBy,
      commissionBy: parsed.data.commissionBy,
      extraSizeBy: parsed.data.extraSizeBy,
      length: parsed.data.length,
      width: parsed.data.width,
      height: parsed.data.height,
      mapUrl: parsed.data.mapUrl || null,
      notes: order.notes?.trim().slice(0, 500) || null,
      stickerNotes: parsed.data.stickerNotes || null,
    });
  } catch (caught) {
    const uncertain = caught instanceof VanexApiError && caught.outcomeUncertain;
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
        ? `${errorMessage(caught)} رقم الحجز: ${reservation}. لا تعِد الإرسال قبل التحقق من قائمة Vanex.`
        : errorMessage(caught),
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from("orders")
    .update({ tracking_number: packageCode })
    .eq("id", order.id)
    .eq("tracking_number", reservation)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return {
      ok: true,
      packageCode,
      message: `أنشأ Vanex الشحنة ${packageCode}، لكن تعذر تحديث رقم التتبع المحجوز. لا تعِد الإرسال؛ استبدل الرقم المحجوز يدوياً.`,
    };
  }

  let auditFailed = false;
  try {
    await recordAdminAuditEvent({
      action: "ADMIN_ACTION",
      entityType: "vanex_shipment",
      entityId: order.id,
      summary: `إنشاء شحنة Vanex للطلب ${order.order_number}`,
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
        vanex_package_code: packageCode,
        city_id: cityId,
        area_id: areaId,
        goods_price_lyd: goodsPrice,
        currency_type_id: foreignTotalAmount !== null ? 2 : null,
        total_amount: foreignTotalAmount,
        paid_by: parsed.data.paidBy,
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
      ? `أنشأ Vanex الشحنة ${packageCode} وحُفظ رقمها، لكن تعذر تسجيل الحدث في سجل التدقيق.`
      : `أنشأ Vanex الشحنة ${packageCode} وحُفظ رقمها في خانة التتبع العامة.`,
  };
}
