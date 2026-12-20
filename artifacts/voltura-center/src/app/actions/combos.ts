"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminMutationClient } from "@/lib/auth";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import { lydFromUsd } from "@/lib/currency";

export type ComboActionState = { ok: boolean; message: string; id?: number };

const itemSchema = z.object({
  productId: z.number().int().positive(),
  variantId: z.number().int().positive().nullable(),
  quantity: z.number().int().min(1).max(99),
});

const offerSchema = z.object({
  id: z.number().int().positive().nullable(),
  name: z.string().trim().min(2, "اكتب اسم العرض").max(100),
  description: z.string().trim().max(500).nullable(),
  priceUsd: z.number().positive("أدخل سعر الكومبو بالدولار"),
  isActive: z.boolean(),
  items: z.array(itemSchema).min(2, "أضف منتجين على الأقل").max(10, "الحد الأعلى 10 منتجات"),
}).superRefine((offer, context) => {
  const productIds = offer.items.map((item) => item.productId);
  if (new Set(productIds).size !== productIds.length) {
    context.addIssue({ code: "custom", message: "لا تكرر المنتج داخل العرض" });
  }
});

function parseOptionalNumber(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function revalidateComboPages() {
  revalidatePath("/admin/combos");
  revalidatePath("/offers");
  revalidatePath("/");
}

export async function saveComboOffer(
  _previous: ComboActionState,
  formData: FormData,
): Promise<ComboActionState> {
  let rawItems: unknown;
  try {
    rawItems = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { ok: false, message: "قائمة المنتجات غير صالحة." };
  }

  const parsed = offerSchema.safeParse({
    id: parseOptionalNumber(formData.get("id")),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? "").trim() || null,
    priceUsd: parseOptionalNumber(formData.get("priceUsd")),
    isActive: formData.get("isActive") === "on",
    items: rawItems,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "راجع بيانات العرض." };

  const offer = parsed.data;
  const { supabase } = await getAdminMutationClient("combos", offer.id ? "edit" : "create");
  const { data: settings, error: settingsError } = await supabase
    .from("store_settings")
    .select("usd_to_lyd")
    .eq("id", 1)
    .maybeSingle();
  const exchangeRate = Number(settings?.usd_to_lyd);
  if (settingsError || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    return { ok: false, message: "تعذّر قراءة سعر الصرف الحالي." };
  }
  const { data, error } = await supabase.rpc("admin_save_bundle_offer", {
    p_id: offer.id,
    p_name: offer.name,
    p_description: offer.description,
    p_price_lyd: lydFromUsd(offer.priceUsd, exchangeRate),
    p_price_usd: offer.priceUsd,
    p_starts_at: null,
    p_ends_at: null,
    p_is_active: offer.isActive,
    p_items: offer.items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId,
      quantity: item.quantity,
    })),
  });
  if (error || data === null) {
    return { ok: false, message: error?.message.includes("سعر الكومبو")
      ? "يجب أن يكون سعر الكومبو أقل من مجموع أسعار المنتجات بالدولار."
      : "تعذّر حفظ العرض. تحقق من المنتجات والأسعار والمخزون." };
  }

  await recordAdminAuditEvent({
    action: "ADMIN_ACTION",
    entityType: "bundle_offer",
    entityId: String(data),
    summary: `${offer.id ? "تعديل" : "إنشاء"} عرض كومبو: ${offer.name}`,
    metadata: { name: offer.name, items: offer.items.length, active: offer.isActive },
  });
  revalidateComboPages();
  return { ok: true, id: data, message: offer.id ? "تم تحديث عرض الكومبو." : "تم إنشاء عرض الكومبو." };
}

export async function deactivateComboOffer(id: number): Promise<ComboActionState> {
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, message: "رقم العرض غير صالح." };
  const { supabase } = await getAdminMutationClient("combos", "delete");
  const { data, error } = await supabase
    .from("bundle_offers")
    .update({ is_active: false })
    .eq("id", id)
    .select("id,name")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "تعذّر إيقاف العرض." };

  await recordAdminAuditEvent({
    action: "ADMIN_ACTION",
    entityType: "bundle_offer",
    entityId: String(id),
    summary: `إيقاف عرض كومبو: ${data.name}`,
    metadata: { active: false },
  });
  revalidateComboPages();
  return { ok: true, message: "تم إيقاف العرض." };
}
