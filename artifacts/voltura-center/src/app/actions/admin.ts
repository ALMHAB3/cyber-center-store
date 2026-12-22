"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  getAdminDataClient,
  getAdminMutationClient,
  requireAdmin,
} from "@/lib/auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { recordAdminAuditEvent } from "@/lib/admin-audit";
import {
  buildSafeBrandLogoSvg,
  createBrandLogoVectorPath,
  getOriginalBrandLogoPath,
  isGeneratedBrandLogoVectorPath,
  isBrandRasterStoragePath,
  isSafeGeneratedBrandLogoSvg,
  rasterImageMimeType,
  validateBrandLogoVector,
} from "@/lib/brand-logo-vector";
import { type OrderStatus } from "@/lib/site";
import {
  bannerSchema,
  accountingExpenseSchema,
  accountingExpenseTemplateSchema,
  accountingOpeningBalancesSchema,
  accountingSupplierSchema,
  expensePaymentSchema,
  inventoryReceiptFinancialCorrectionSchema,
  inventoryReceiptEditSchema,
  inventoryReceiptSchema,
  inventoryShipmentArrivalSchema,
  recurringMonthSchema,
  salaryExpenseSchema,
  salaryTemplateSchema,
  salaryTemplateUpdateSchema,
  supplierPaymentSchema,
  treasuryExternalIncomeSchema,
  treasuryCashOutSchema,
  treasuryOpeningBalancesSchema,
  zakatAssessmentSchema,
  annualGoalsSchema,
  settingsSchema,
  brandSchema,
  categorySchema,
  citySchema,
  couponSchema,
  productSchema,
  type ProductFormValues,
} from "@/lib/admin-schemas";
import { hijriYearAnniversary } from "@/lib/hijri-calendar";
import { formatDate } from "@/lib/format";
import { receiptEditLockMessage, receiptEditLockReason } from "@/lib/inventory-receipt-edit-policy";
import { customerWhatsAppLink, orderStatusMessage } from "@/lib/whatsapp";
import { libyanPhone } from "@/lib/validation";
import { parseAdminPermissionFields, type AdminPermissionModule } from "@/lib/admin-permissions";

export type ActionResult = { ok: boolean; message: string; id?: number; warrantyInvoiceId?: string; warrantyInvoiceNumber?: string; whatsappUrl?: string; updatedStatus?: string; nextIdempotencyKey?: string };

const bool = (fd: FormData, key: string) => fd.get(key) === "on" || fd.get(key) === "true";
const str = (fd: FormData, key: string) => (fd.get(key) as string | null) ?? undefined;

function dbError(error: { code?: string; message: string }): ActionResult {
  if (error.code === "23505") return { ok: false, message: "القيمة مستخدمة مسبقاً (الرابط أو الكود أو SKU مكرر)" };
  if (error.code === "23503") return { ok: false, message: "لا يمكن الحذف: هذا العنصر مرتبط بطلبات أو منتجات" };
  return { ok: false, message: error.message };
}
function refreshStore() {
  revalidatePath("/", "layout");
}

export async function createUsernameProductAdmin(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const current = await requireAdmin();
  const parsed = z.object({
    name: z.string().trim().min(2, "اكتب اسم المدير").max(100),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,31}$/, "اسم المستخدم 3–32 حرفاً إنجليزياً أو رقماً أو شرطة"),
    password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(128, "كلمة المرور طويلة جداً"),
  }).safeParse({
    name: str(formData, "name"),
    username: str(formData, "username"),
    password: str(formData, "password"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const permissions = parseAdminPermissionFields(formData.getAll("permission"));
  if (!Object.values(permissions).some((module) => module?.view)) {
    return { ok: false, message: "امنح المدير صلاحية مشاهدة قسم واحد على الأقل." };
  }

  const service = createServiceRoleClient(current.user.id);
  const { data: existing, error: lookupError } = await service
    .from("profiles")
    .select("id")
    .eq("username", parsed.data.username)
    .maybeSingle();
  if (lookupError) return { ok: false, message: "تعذّر التحقق من اسم المستخدم." };
  if (existing) return { ok: false, message: "اسم المستخدم مستخدم بالفعل." };

  const internalEmail = `${parsed.data.username}@admins.volturacenter.invalid`;
  const { data, error } = await service.auth.admin.createUser({
    email: internalEmail,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.name },
  });
  if (error || !data.user) {
    return { ok: false, message: "تعذّر إنشاء الحساب. تحقق من اسم المستخدم ثم أعد المحاولة." };
  }

  const { error: profileError } = await service
    .from("profiles")
    .upsert({
      id: data.user.id,
      role: "admin",
      is_owner: false,
      full_name: parsed.data.name,
      username: parsed.data.username,
      admin_permissions: permissions,
    }, { onConflict: "id" });
  if (profileError) {
    await service.auth.admin.deleteUser(data.user.id);
    return { ok: false, message: "تعذّر إعداد صلاحيات المدير؛ أُلغي الحساب." };
  }

  revalidatePath("/admin/admins");
  return { ok: true, message: "تم إنشاء الحساب من دون إرسال بريد. أعطِ المدير اسم المستخدم وكلمة المرور عبر قناة آمنة." };
}

export async function updateAdminAccount(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const current = await requireAdmin();
  const parsed = z.object({
    id: z.string().uuid("حساب المدير غير صالح"),
    name: z.string().trim().min(2, "اكتب اسم المدير").max(100),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,31}$/, "اسم المستخدم 3–32 حرفاً إنجليزياً أو رقماً أو شرطة"),
  }).safeParse({
    id: str(formData, "id"),
    name: str(formData, "name"),
    username: str(formData, "username"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const permissions = parseAdminPermissionFields(formData.getAll("permission"));

  const service = createServiceRoleClient(current.user.id);
  const { data: existing, error: lookupError } = await service
    .from("profiles")
    .select("id")
    .eq("id", parsed.data.id)
    .eq("role", "admin")
    .eq("is_owner", false)
    .maybeSingle();
  if (lookupError || !existing) return { ok: false, message: "لم يتم العثور على حساب مدير قابل للتعديل." };

  const { data: usernameOwner, error: usernameError } = await service
    .from("profiles")
    .select("id")
    .eq("username", parsed.data.username)
    .neq("id", parsed.data.id)
    .maybeSingle();
  if (usernameError) return { ok: false, message: "تعذّر التحقق من اسم المستخدم." };
  if (usernameOwner) return { ok: false, message: "اسم المستخدم مستخدم بالفعل." };

  const { error } = await service
    .from("profiles")
    .update({
      full_name: parsed.data.name,
      username: parsed.data.username,
      admin_permissions: permissions,
    })
    .eq("id", parsed.data.id)
    .eq("role", "admin")
    .eq("is_owner", false);
  if (error) return dbError(error);

  revalidatePath("/admin/admins");
  revalidatePath("/", "layout");
  return { ok: true, message: "تم تحديث بيانات المدير وصلاحياته." };
}

export async function deleteUsernameProductAdmin(id: string): Promise<ActionResult> {
  const current = await requireAdmin();
  const parsedId = z.string().uuid("حساب المدير غير صالح").safeParse(id);
  if (!parsedId.success) return { ok: false, message: parsedId.error.issues[0].message };
  if (parsedId.data === current.user.id) {
    return { ok: false, message: "لا يمكنك حذف حسابك الحالي من هذه الصفحة." };
  }

  const service = createServiceRoleClient(current.user.id);
  const { data: manager, error: lookupError } = await service
    .from("profiles")
    .select("id,full_name,username")
    .eq("id", parsedId.data)
    .eq("role", "admin")
    .eq("is_owner", false)
    .maybeSingle();
  if (lookupError || !manager) return { ok: false, message: "لم يتم العثور على حساب مدير إضافي قابل للحذف." };

  const { error: deleteError } = await service.auth.admin.deleteUser(manager.id);
  if (deleteError) return { ok: false, message: "تعذّر حذف حساب المدير." };

  revalidatePath("/admin/admins");
  revalidatePath("/", "layout");
  try {
    await recordAdminAuditEvent({
      action: "ADMIN_ACTION",
      entityType: "admin_account",
      entityId: manager.id,
      summary: "حذف حساب مدير",
      metadata: { username: manager.username, full_name: manager.full_name },
    });
    return { ok: true, message: "تم حذف حساب المدير نهائياً." };
  } catch {
    return { ok: true, message: "تم حذف الحساب، لكن تعذّر تسجيل العملية في سجل التدقيق." };
  }
}

export async function resetUsernameProductAdminPassword(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const current = await requireAdmin();
  const parsed = z.object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,31}$/, "اسم المستخدم غير صالح"),
    password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(128, "كلمة المرور طويلة جداً"),
  }).safeParse({
    username: str(formData, "username"),
    password: str(formData, "password"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const service = createServiceRoleClient(current.user.id);
  const { data: profile, error: lookupError } = await service
    .from("profiles")
    .select("id")
    .eq("username", parsed.data.username)
    .eq("role", "admin")
    .eq("is_owner", false)
    .maybeSingle();
  if (lookupError || !profile) return { ok: false, message: "لم يتم العثور على مدير بهذا الاسم." };

  const { error } = await service.auth.admin.updateUserById(profile.id, { password: parsed.data.password });
  if (error) return { ok: false, message: "تعذّر تغيير كلمة المرور." };
  await recordAdminAuditEvent({
    action: "ADMIN_ACTION",
    entityType: "admin_account",
    entityId: profile.id,
    summary: "إعادة تعيين كلمة مرور مدير",
    metadata: { username: parsed.data.username },
  });
  return { ok: true, message: "تم تغيير كلمة مرور المدير من دون إرسال بريد." };
}

// ───────────── Products ─────────────
export async function saveProduct(id: number | null, values: ProductFormValues): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("products", id ? "edit" : "create");
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;

  const row = {
    name: d.name,
    slug: d.slug,
    sku: d.sku || null,
    category_id: d.categoryId,
    brand_id: d.brandId,
    description: d.description || null,
    // The dinar price is calculated by the database from price_usd and the exchange rate.
    price_usd: d.priceUsd,
    discount_percent: d.discountPercent,
    quantity_offer_tiers: d.quantityOffers
      .map((offer) => ({ quantity: offer.quantity, priceUsd: offer.priceUsd }))
      .sort((a, b) => a.quantity - b.quantity),
    quantity_offer_min_quantity: d.quantityOffers[0]?.quantity ?? null,
    quantity_offer_price_usd: d.quantityOffers[0]?.priceUsd ?? null,
    unassigned_stock: d.stock,
    reorder_threshold: d.reorderThreshold,
    warranty_months: d.warrantyMonths,
    offer_ends_at: d.offerEndsAt ? new Date(d.offerEndsAt).toISOString() : null,
    is_featured: d.isFeatured,
    is_active: d.isActive,
    show_stock_quantity: d.showStockQuantity,
    show_in_coming_soon: d.showInComingSoon,
    specs: Object.fromEntries(d.specs.filter((s) => s.key && s.value).map((s) => [s.key, s.value])),
  };

  let productId = id;
  if (id) {
    const { error } = await supabase.from("products").update(row).eq("id", id);
    if (error) return dbError(error);
  } else {
    const { data, error } = await supabase
      .from("products")
      .insert({ ...row, stock: d.stock, created_by: current.user.id })
      .select("id")
      .single();
    if (error) return dbError(error);
    productId = data.id;
  }

  // Cost prices are owner-only; restricted product admins never write them.
  if (current.isOwner) {
    const { error: costError } =
      d.costUsd === null
        ? await supabase.from("product_costs").delete().eq("product_id", productId!)
        : await supabase.from("product_costs").upsert({ product_id: productId!, cost_usd: d.costUsd, updated_at: new Date().toISOString() });
    if (costError) return dbError(costError);
  }

  // Restricted admins may add images to products they just created, never replace existing images.
  if (id) await supabase.from("product_images").delete().eq("product_id", productId!);
  if (d.images.length) {
    const { error } = await supabase
      .from("product_images")
      .insert(d.images.map((img, i) => ({ product_id: productId!, path: img.path, alt: d.name, sort_order: i })));
    if (error) return dbError(error);
  }

  const variantPayload = {
    p_product_id: productId!,
    p_variants: d.variants.map((variant) => ({
      variant_id: variant.variantId,
      color_name: variant.colorName,
      color_hex: variant.colorHex,
      sku: variant.sku || null,
      image_path: variant.imagePath,
      stock: variant.stock,
    })),
  };
  const { error: variantsError } = current.isOwner || id
    ? await supabase.rpc("save_product_variants", variantPayload)
    : await supabase.rpc("add_product_variants", variantPayload);
  if (variantsError) return dbError(variantsError);

  revalidatePath("/admin/products");
  refreshStore();
  return { ok: true, message: "تم حفظ المنتج", id: productId! };
}

export async function deleteProduct(id: number): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("products", "delete");
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: "تم حذف المنتج" };
}

// ───────────── Store settings: exchange rate ─────────────
export async function saveSettings(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("settings", "edit");
  const parsed = settingsSchema.safeParse({ usdToLyd: fd.get("usdToLyd") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  // Updating the rate reprices every product in the database (trigger).
  const { error } = await supabase
    .from("store_settings")
    .update({ usd_to_lyd: parsed.data.usdToLyd, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: `تم حفظ سعر الصرف وتحديث أسعار كل المنتجات (1$ = ${parsed.data.usdToLyd} د.ل)` };
}

export async function saveAnnualGoals(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("reports", "edit");
  const parsed = annualGoalsSchema.safeParse({
    year: fd.get("year"),
    revenueTarget: fd.get("revenueTarget"),
    profitTarget: fd.get("profitTarget"),
    ordersTarget: fd.get("ordersTarget"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const { error } = await supabase.from("annual_goals").upsert(
    {
      year: parsed.data.year,
      revenue_target: parsed.data.revenueTarget,
      profit_target: parsed.data.profitTarget,
      orders_target: parsed.data.ordersTarget,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "year" },
  );
  if (error) return dbError(error);

  revalidatePath("/admin/reports");
  return { ok: true, message: `تم حفظ أهداف سنة ${parsed.data.year}` };
}

export async function saveAccountingSupplier(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "create");
  const parsed = accountingSupplierSchema.safeParse({
    name: str(fd, "name"),
    phone: str(fd, "phone"),
    email: str(fd, "email"),
    notes: str(fd, "notes"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.from("accounting_suppliers").insert({
    name: d.name,
    phone: d.phone || null,
    email: d.email || null,
    notes: d.notes || null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (error?.code === "23505") return { ok: false, message: "اسم المورد مسجل مسبقاً" };
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/purchases");
  revalidatePath("/admin/accounting");
  return { ok: true, message: `تم حفظ المورد ${d.name}` };
}

export async function createIncomingShipment(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "create");
  let items: unknown;
  let invoiceAttachments: unknown;
  try {
    items = JSON.parse(String(fd.get("itemsJson") ?? ""));
  } catch {
    return { ok: false, message: "تحقق من قائمة المنتجات في الشحنة" };
  }
  try {
    invoiceAttachments = JSON.parse(String(fd.get("invoiceAttachmentsJson") ?? "[]"));
  } catch {
    return { ok: false, message: "تحقق من ملفات فاتورة المورد المرفقة" };
  }
  const parsed = inventoryReceiptSchema.safeParse({
    supplierId: fd.get("supplierId"),
    invoiceCurrency: str(fd, "invoiceCurrency"),
    invoiceExchangeRate: fd.get("invoiceExchangeRate"),
    invoiceRef: str(fd, "invoiceRef"),
    invoiceAttachments,
    expectedArrivalOn: str(fd, "expectedArrivalOn"),
    shippingCostUsd: fd.get("shippingCostUsd") || 0,
    customsCostUsd: fd.get("customsCostUsd") || 0,
    notes: str(fd, "notes"),
    idempotencyKey: str(fd, "idempotencyKey"),
    items,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const invoiceFolder = `receipts/${d.idempotencyKey}`;
  const invoicePaths = new Set(d.invoiceAttachments.map((attachment) => attachment.path));
  const validInvoicePath = new RegExp(`^${invoiceFolder}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(pdf|jpg|png|webp)$`, "i");
  if (invoicePaths.size !== d.invoiceAttachments.length || d.invoiceAttachments.some((attachment) => !validInvoicePath.test(attachment.path))) {
    return { ok: false, message: "مسار أحد مرفقات الفاتورة غير صحيح؛ أعد رفع الملف" };
  }
  if (d.invoiceAttachments.length) {
    const { data: uploadedFiles, error: uploadedFilesError } = await supabase.storage
      .from("supplier-invoices")
      .list(invoiceFolder, { limit: 20 });
    if (uploadedFilesError) return { ok: false, message: "تعذر التحقق من الملفات المرفوعة للفاتورة" };
    const availablePaths = new Set((uploadedFiles ?? []).map((file) => `${invoiceFolder}/${file.name}`));
    if (d.invoiceAttachments.some((attachment) => !availablePaths.has(attachment.path))) {
      return { ok: false, message: "لم نعثر على أحد ملفات الفاتورة المرفوعة؛ أعد رفعه" };
    }
  }
  const invoiceTotalOriginal = d.items.reduce(
    (sum, item) => sum + item.quantity * item.unitCostInvoice,
    0,
  );
  const { data, error } = await supabase.rpc("create_pending_inventory_shipment_with_invoice_currency", {
    p_supplier_id: d.supplierId,
    p_invoice_ref: d.invoiceRef || "",
    p_expected_arrival_on: d.expectedArrivalOn || null,
    p_shipping_cost_usd: d.shippingCostUsd,
    p_customs_cost_usd: d.customsCostUsd,
    p_notes: d.notes || "",
    p_idempotency_key: d.idempotencyKey,
    p_invoice_currency: d.invoiceCurrency,
    p_invoice_exchange_rate: d.invoiceCurrency === "CNY" ? d.invoiceExchangeRate : 1,
    p_invoice_total_original: Math.round(invoiceTotalOriginal * 100) / 100,
    p_items: d.items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId,
      new_product: item.newProduct ? {
        name: item.newProduct.name,
        slug: item.newProduct.slug,
        sku: item.newProduct.sku || null,
        category_id: item.newProduct.categoryId,
        brand_id: item.newProduct.brandId,
        description: item.newProduct.description || null,
        price_usd: item.newProduct.priceUsd,
        discount_percent: item.newProduct.discountPercent,
        warranty_months: item.newProduct.warrantyMonths,
        offer_ends_at: item.newProduct.offerEndsAt || null,
        is_featured: item.newProduct.isFeatured,
        is_active: item.newProduct.isActive,
        specs: item.newProduct.specs,
        images: item.newProduct.images.map((image) => image.path),
        variants: item.newProduct.variants.map((variant) => ({
          color_name: variant.colorName,
          color_hex: variant.colorHex,
          sku: variant.sku || null,
          image_path: variant.imagePath,
          shipment_quantity: variant.shipmentQuantity,
        })),
      } : null,
      quantity: item.quantity,
      unit_cost_invoice: item.unitCostInvoice,
    })),
  });
  if (error) return dbError(error);
  const result = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
  const receiptId = typeof result.receipt_id === "string" ? result.receipt_id : "";
  if (!receiptId) return { ok: false, message: "تمت معالجة الشحنة لكن تعذر ربط رقم الفاتورة" };
  if (d.invoiceAttachments.length) {
    const { error: attachmentsError } = await supabase.from("inventory_receipt_attachments").upsert(
      d.invoiceAttachments.map((attachment) => ({
        receipt_id: receiptId,
        object_path: attachment.path,
        file_name: attachment.fileName,
        content_type: attachment.contentType,
        file_size: attachment.fileSize,
      })),
      { onConflict: "object_path", ignoreDuplicates: true },
    );
    if (attachmentsError) {
      return { ok: false, message: "سُجلت الشحنة لكن تعذر ربط ملفات الفاتورة؛ أعد إرسال النموذج" };
    }
  }
  revalidatePath("/admin/accounting/purchases");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/products");
  revalidatePath("/admin/reports");
  return {
    ok: true,
    message: result.already_processed
      ? "فاتورة الشحنة مسجلة مسبقاً؛ لم يُضف المخزون"
      : d.invoiceAttachments.length
        ? "تم تسجيل فاتورة البضاعة القادمة وربط ملفات المورد؛ سيُضاف المخزون عند تأكيد الوصول"
        : "تم تسجيل فاتورة البضاعة القادمة؛ سيُضاف المخزون عند تأكيد الوصول",
  };
}

export async function markIncomingShipmentArrived(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "edit");
  const parsed = inventoryShipmentArrivalSchema.safeParse({
    receiptId: str(fd, "receiptId"),
    receivedOn: str(fd, "receivedOn"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const { data, error } = await supabase.rpc("receive_pending_inventory_shipment_with_invoice_currency", {
    p_receipt_id: parsed.data.receiptId,
    p_received_on: parsed.data.receivedOn,
  });
  if (error) return dbError(error);
  const result = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
  revalidatePath("/admin/accounting/purchases");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/products");
  revalidatePath("/admin/reports");
  refreshStore();
  return {
    ok: true,
    message: result.already_processed
      ? "الشحنة مسجلة كواصلة مسبقاً؛ لم يُضف المخزون مرة أخرى"
      : "تم تأكيد وصول الشحنة وتحديث المخزون وتكلفة الأصناف",
  };
}

export async function removeTemporarySupplierInvoice(path: string, idempotencyKey: string): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "create");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return { ok: false, message: "معرّف الشحنة غير صالح." };
  }
  const folder = `receipts/${idempotencyKey}`;
  const validPath = new RegExp(`^${folder}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(pdf|jpg|png|webp)$`, "i");
  if (!validPath.test(path)) return { ok: false, message: "مسار ملف الفاتورة غير صالح." };

  const { data: linked, error: lookupError } = await supabase
    .from("inventory_receipt_attachments")
    .select("object_path")
    .eq("object_path", path)
    .maybeSingle();
  if (lookupError) return { ok: false, message: "تعذر التحقق من ارتباط الملف بفاتورة." };
  if (linked) return { ok: false, message: "لا يمكن حذف ملف مرتبط بفاتورة محفوظة." };

  const { error } = await supabase.storage.from("supplier-invoices").remove([path]);
  if (error) return { ok: false, message: "تعذر حذف الملف المرفوع." };
  await recordAdminAuditEvent({
    action: "ADMIN_ACTION",
    entityType: "supplier_invoice_upload",
    entityId: path,
    summary: "حذف ملف فاتورة مورد مؤقت",
    metadata: { bucket: "supplier-invoices" },
  });
  return { ok: true, message: "تم حذف الملف المرفوع." };
}

export async function editInventoryReceipt(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "edit");

  let items: unknown;
  let invoiceAttachments: unknown;
  try {
    items = JSON.parse(String(fd.get("itemsJson") ?? ""));
  } catch {
    return { ok: false, message: "تحقق من أصناف الفاتورة" };
  }
  try {
    invoiceAttachments = JSON.parse(String(fd.get("invoiceAttachmentsJson") ?? "[]"));
  } catch {
    return { ok: false, message: "تحقق من ملفات فاتورة المورد المرفقة" };
  }

  const parsed = inventoryReceiptEditSchema.safeParse({
    receiptId: str(fd, "receiptId"),
    supplierId: fd.get("supplierId"),
    invoiceCurrency: str(fd, "invoiceCurrency"),
    invoiceExchangeRate: fd.get("invoiceExchangeRate"),
    invoiceRef: str(fd, "invoiceRef"),
    invoiceAttachments,
    receivedOn: str(fd, "receivedOn"),
    shippingCostUsd: fd.get("shippingCostUsd"),
    customsCostUsd: fd.get("customsCostUsd"),
    notes: str(fd, "notes"),
    items,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const d = parsed.data;
  const [
    { data: receipt, error: receiptError },
    { count: paymentCount, error: paymentError },
  ] = await Promise.all([
    supabase.from("inventory_receipts")
      .select("created_at,paid_before_system_lyd,status")
      .eq("id", d.receiptId)
      .maybeSingle(),
    supabase.from("supplier_payments")
      .select("id", { count: "exact", head: true })
      .eq("receipt_id", d.receiptId),
  ]);
  if (receiptError || paymentError || !receipt) {
    return { ok: false, message: "تعذر التحقق من الفاتورة أو دفعاتها؛ أوقفنا التعديل احتياطياً." };
  }
  if (receipt.status !== "received") {
    return { ok: false, message: "لا يمكن تعديل فاتورة شحنة في الطريق؛ أكّد وصولها أولاً." };
  }
  const editLockReason = receiptEditLockReason(
    receipt.created_at,
    Number(receipt.paid_before_system_lyd ?? 0) > 0 || (paymentCount ?? 0) > 0,
  );
  if (editLockReason) return { ok: false, message: receiptEditLockMessage(editLockReason) };

  if (d.invoiceAttachments.length) {
    const folder = `receipts/edit-${d.receiptId}`;
    const validPath = new RegExp(`^${folder}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(pdf|jpg|png|webp)$`, "i");
    const paths = new Set(d.invoiceAttachments.map((attachment) => attachment.path));
    if (paths.size !== d.invoiceAttachments.length || d.invoiceAttachments.some((attachment) => !validPath.test(attachment.path))) {
      return { ok: false, message: "مسار أحد مرفقات الفاتورة غير صحيح؛ أعد رفع الملف" };
    }
    const [
      { data: uploadedFiles, error: uploadedFilesError },
      { count: existingAttachmentCount, error: existingAttachmentsError },
    ] = await Promise.all([
      supabase.storage.from("supplier-invoices").list(folder, { limit: 20 }),
      supabase.from("inventory_receipt_attachments").select("id", { count: "exact", head: true }).eq("receipt_id", d.receiptId),
    ]);
    if (uploadedFilesError || existingAttachmentsError) {
      return { ok: false, message: "تعذر التحقق من ملفات الفاتورة الحالية" };
    }
    const availablePaths = new Set((uploadedFiles ?? []).map((file) => `${folder}/${file.name}`));
    if (d.invoiceAttachments.some((attachment) => !availablePaths.has(attachment.path))) {
      return { ok: false, message: "لم نعثر على أحد ملفات الفاتورة المرفوعة؛ أعد رفعه" };
    }
    if ((existingAttachmentCount ?? 0) + d.invoiceAttachments.length > 10) {
      return { ok: false, message: "الحد الأقصى 10 ملفات للفاتورة" };
    }
  }
  const invoiceTotalOriginal = d.items.reduce(
    (sum, item) => sum + item.quantity * item.unitCostInvoice,
    0,
  );
  const { error } = await supabase.rpc("edit_inventory_receipt_with_invoice_currency", {
    p_receipt_id: d.receiptId,
    p_supplier_id: d.supplierId,
    p_invoice_ref: d.invoiceRef || "",
    p_received_on: d.receivedOn,
    p_shipping_cost_usd: d.shippingCostUsd,
    p_customs_cost_usd: d.customsCostUsd,
    p_notes: d.notes || "",
    p_invoice_currency: d.invoiceCurrency,
    p_invoice_exchange_rate: d.invoiceCurrency === "CNY" ? d.invoiceExchangeRate : 1,
    p_invoice_total_original: Math.round(invoiceTotalOriginal * 100) / 100,
    p_items: d.items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId,
      quantity: item.quantity,
      unit_cost_invoice: item.unitCostInvoice,
    })),
  });
  if (error) return dbError(error);
  if (d.invoiceAttachments.length) {
    const { error: attachmentsError } = await supabase.from("inventory_receipt_attachments").upsert(
      d.invoiceAttachments.map((attachment) => ({
        receipt_id: d.receiptId,
        object_path: attachment.path,
        file_name: attachment.fileName,
        content_type: attachment.contentType,
        file_size: attachment.fileSize,
      })),
      { onConflict: "object_path", ignoreDuplicates: true },
    );
    if (attachmentsError) return { ok: false, message: "تم تعديل الفاتورة لكن تعذر ربط الملفات الجديدة" };
  }

  revalidatePath("/admin/accounting/purchases");
  revalidatePath(`/admin/accounting/purchases/${d.receiptId}/edit`);
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/products");
  revalidatePath("/admin/reports");
  refreshStore();
  return { ok: true, message: "تم تعديل فاتورة الشحن وتحديث المخزون مع الحفاظ على الدفعات" };
}

export async function correctInventoryReceiptFinancialsOnce(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const current = await requireAdmin();
  const supabase = createServiceRoleClient(current.user.id);
  let items: unknown;
  try {
    items = JSON.parse(String(fd.get("itemsJson") ?? ""));
  } catch {
    return { ok: false, message: "تحقق من أصناف الفاتورة" };
  }

  const parsed = inventoryReceiptFinancialCorrectionSchema.safeParse({
    receiptId: str(fd, "receiptId"),
    invoiceCurrency: str(fd, "invoiceCurrency"),
    invoiceExchangeRate: fd.get("invoiceExchangeRate"),
    shippingCostUsd: fd.get("shippingCostUsd"),
    customsCostUsd: fd.get("customsCostUsd"),
    items,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const value = parsed.data;
  const invoiceTotalOriginal = value.items.reduce(
    (sum, item) => sum + item.quantity * item.unitCostInvoice,
    0,
  );
  const { error } = await supabase.rpc("correct_received_inventory_receipt_financials_once", {
    p_receipt_id: value.receiptId,
    p_shipping_cost_usd: value.shippingCostUsd,
    p_customs_cost_usd: value.customsCostUsd,
    p_invoice_currency: value.invoiceCurrency,
    p_invoice_exchange_rate: value.invoiceCurrency === "CNY" ? value.invoiceExchangeRate : 1,
    p_invoice_total_original: Math.round(invoiceTotalOriginal * 100) / 100,
    p_items: value.items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId,
      quantity: item.quantity,
      unit_cost_invoice: item.unitCostInvoice,
    })),
  });
  if (error) return dbError(error);

  revalidatePath("/admin/accounting/purchases");
  revalidatePath(`/admin/accounting/purchases/${value.receiptId}/edit`);
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/products");
  revalidatePath("/admin/reports");
  refreshStore();
  return { ok: true, message: "تم تصحيح القيمة المالية لهذه الشحنة؛ لا يمكن تعديلها مرة أخرى" };
}

export async function getShipmentProductVariants(productId: number): Promise<{
  ok: boolean;
  variants: { id: number; colorName: string; colorHex: string; imagePath: string; stock: number; sku: string | null }[];
}> {
  const supabase = await getAdminDataClient("shipments", "view");
  if (!Number.isSafeInteger(productId) || productId <= 0) return { ok: false, variants: [] };
  const { data, error } = await supabase
    .from("product_variants")
    .select("id,color_name,color_hex,image_path,stock,sku")
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("id");
  if (error) return { ok: false, variants: [] };
  return {
    ok: true,
    variants: (data ?? []).map((variant) => ({
      id: variant.id,
      colorName: variant.color_name,
      colorHex: variant.color_hex,
      imagePath: variant.image_path,
      stock: variant.stock,
      sku: variant.sku,
    })),
  };
}

export async function recordSupplierPayment(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("shipments", "edit");
  const parsed = supplierPaymentSchema.safeParse({
    receiptId: str(fd, "receiptId"),
    amount: fd.get("amount"),
    currency: str(fd, "currency"),
    paidOn: str(fd, "paidOn"),
    accountId: str(fd, "accountId"),
    paymentType: str(fd, "paymentType"),
    notes: str(fd, "notes"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.rpc("record_supplier_payment_for_account", {
    p_receipt_id: d.receiptId,
    p_amount: d.amount,
    p_currency: d.currency,
    p_paid_on: d.paidOn,
    p_account_id: d.accountId,
    p_payment_type: d.paymentType,
    p_notes: d.notes || "",
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/purchases");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/zakat");
  return {
    ok: true,
    message: `تم تسجيل دفعة ${d.paymentType === "goods" ? "البضاعة" : "الشحن والتخليص"} بـ${d.currency === "USD" ? "الدولار" : "الدينار"} وخصم مقابلها بالدينار`,
  };
}

export async function saveAccountingExpense(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = accountingExpenseSchema.safeParse({
    expenseType: str(fd, "expenseType"),
    category: str(fd, "category"),
    description: str(fd, "description"),
    amount: fd.get("amount"),
    currency: str(fd, "currency"),
    incurredOn: str(fd, "incurredOn"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.from("accounting_expenses").insert({
    expense_type: d.expenseType,
    category: d.category,
    description: d.description,
    amount_lyd: 1,
    amount_original: d.amount,
    currency: d.currency,
    exchange_rate_lyd: 1,
    incurred_on: d.incurredOn,
    created_by: current.user.id,
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/expenses");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم تسجيل المصروف" };
}

export async function saveAccountingExpenseTemplate(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = accountingExpenseTemplateSchema.safeParse({
    title: str(fd, "title"),
    expenseType: str(fd, "expenseType"),
    category: str(fd, "category"),
    amount: fd.get("amount"),
    currency: str(fd, "currency"),
    dayOfMonth: fd.get("dayOfMonth"),
    startsOn: str(fd, "startsOn"),
    endsOn: str(fd, "endsOn"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.endsOn && d.endsOn < d.startsOn) return { ok: false, message: "تاريخ الانتهاء يسبق تاريخ البداية" };
  const { error } = await supabase.from("accounting_expense_templates").insert({
    title: d.title,
    expense_type: d.expenseType,
    category: d.category,
    amount_lyd: 1,
    amount_original: d.amount,
    currency: d.currency,
    exchange_rate_lyd: 1,
    day_of_month: d.dayOfMonth,
    starts_on: d.startsOn,
    ends_on: d.endsOn || null,
    created_by: current.user.id,
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/expenses");
  return { ok: true, message: "تم حفظ المصروف الشهري المتكرر" };
}

export async function saveSalaryExpense(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = salaryExpenseSchema.safeParse({
    description: str(fd, "description"),
    amount: fd.get("amount"),
    incurredOn: str(fd, "incurredOn"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.from("accounting_expenses").insert({
    expense_type: "salary",
    category: "راتب الإدارة",
    description: d.description,
    amount_lyd: 1,
    amount_original: d.amount,
    currency: "LYD",
    exchange_rate_lyd: 1,
    incurred_on: d.incurredOn,
    created_by: current.user.id,
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/salaries");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم تسجيل الراتب بالدينار" };
}

export async function saveSalaryTemplate(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = salaryTemplateSchema.safeParse({
    title: str(fd, "title"),
    amount: fd.get("amount"),
    startsOn: str(fd, "startsOn"),
    endsOn: str(fd, "endsOn"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.endsOn && d.endsOn < d.startsOn) return { ok: false, message: "تاريخ الانتهاء يسبق تاريخ البداية" };
  const { error } = await supabase.from("accounting_expense_templates").insert({
    title: d.title,
    expense_type: "salary",
    category: "رواتب الإدارة",
    amount_lyd: 1,
    amount_original: d.amount,
    currency: "LYD",
    exchange_rate_lyd: 1,
    day_of_month: 1,
    starts_on: d.startsOn,
    ends_on: d.endsOn || null,
    created_by: current.user.id,
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/salaries");
  revalidatePath("/admin/accounting");
  return { ok: true, message: "تم حفظ الراتب المتكرر؛ يبدأ في أول الشهر المحدد" };
}

export async function updateSalaryTemplate(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "edit");
  const parsed = salaryTemplateUpdateSchema.safeParse({
    templateId: fd.get("templateId"),
    amount: fd.get("amount"),
    endsOn: str(fd, "endsOn"),
    isActive: str(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { data: template, error: templateError } = await supabase
    .from("accounting_expense_templates")
    .select("id,starts_on")
    .eq("id", d.templateId)
    .eq("expense_type", "salary")
    .maybeSingle();
  if (templateError) return dbError(templateError);
  if (!template) return { ok: false, message: "جدول الراتب غير موجود" };
  if (d.endsOn && d.endsOn < template.starts_on) {
    return { ok: false, message: "تاريخ الانتهاء يسبق بداية جدول الراتب" };
  }
  const { error } = await supabase
    .from("accounting_expense_templates")
    .update({
      amount_original: d.amount,
      ends_on: d.endsOn || null,
      is_active: d.isActive,
    })
    .eq("id", d.templateId)
    .eq("expense_type", "salary");
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/salaries");
  revalidatePath("/admin/accounting");
  return {
    ok: true,
    message: "تم تحديث الجدول؛ لن تتغير الرواتب المسجلة سابقاً",
  };
}

export async function generateAccountingExpenses(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = recurringMonthSchema.safeParse({ month: str(fd, "month") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { data, error } = await supabase.rpc("generate_recurring_accounting_expenses", { p_month: parsed.data.month });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/expenses");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  return { ok: true, message: `تم إنشاء ${data} مصروف تشغيل للشهر المختار` };
}

export async function saveTreasuryExternalIncome(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = treasuryExternalIncomeSchema.safeParse({
    category: str(fd, "category"),
    description: str(fd, "description"),
    amount: fd.get("amount"),
    currency: str(fd, "currency"),
    receivedOn: str(fd, "receivedOn"),
    accountId: str(fd, "accountId"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.rpc("record_treasury_external_income", {
    p_category: d.category,
    p_description: d.description,
    p_amount: d.amount,
    p_currency: d.currency,
    p_received_on: d.receivedOn,
    p_account_id: d.accountId,
  });
  if (error) return dbError(error);
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم تسجيل المدخول الخارجي" };
}

export async function saveTreasuryCashOut(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "create");
  const parsed = treasuryCashOutSchema.safeParse({
    category: str(fd, "category"),
    description: str(fd, "description"),
    amount: fd.get("amount"),
    currency: str(fd, "currency"),
    paidOn: str(fd, "paidOn"),
    accountId: str(fd, "accountId"),
    notes: str(fd, "notes"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.rpc("record_treasury_cash_out_account", {
    p_category: d.category,
    p_description: d.description,
    p_amount: d.amount,
    p_currency: d.currency,
    p_paid_on: d.paidOn,
    p_account_id: d.accountId,
    p_notes: d.notes || "",
  });
  if (error) return dbError(error);
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/accounting/expenses");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم تسجيل إيصال الصرف" };
}

export async function saveTreasuryOpeningBalances(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "edit");
  const parsed = treasuryOpeningBalancesSchema.safeParse({
    openingOn: str(fd, "openingOn"),
    northAfricaBank: fd.get("northAfricaBank"),
    nationalCommercialBank: fd.get("nationalCommercialBank"),
    cashLyd: fd.get("cashLyd"),
    cashUsd: fd.get("cashUsd"),
    foreignCurrencyUsd: fd.get("foreignCurrencyUsd"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.rpc("set_treasury_opening_balances", {
    p_opening_on: d.openingOn,
    p_balances: [
      { id: "north_africa_bank", amount: d.northAfricaBank },
      { id: "national_commercial_bank", amount: d.nationalCommercialBank },
      { id: "cash_lyd", amount: d.cashLyd },
      { id: "cash_usd", amount: d.cashUsd },
      { id: "foreign_currency_usd", amount: d.foreignCurrencyUsd },
    ],
  });
  if (error) return dbError(error);
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم حفظ الأرصدة الافتتاحية وتاريخ سريانها مع الاحتفاظ بالحركات السابقة." };
}

export async function saveTreasuryReceivables(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "edit");
  const schema = accountingOpeningBalancesSchema.pick({ asOfDate: true, receivablesLyd: true });
  const parsed = schema.safeParse({
    asOfDate: str(fd, "asOfDate"),
    receivablesLyd: fd.get("receivablesLyd"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const { data: openingBalance, error: lookupError } = await supabase
    .from("accounting_opening_balances")
    .select("id")
    .eq("id", 1)
    .maybeSingle();
  if (lookupError) return dbError(lookupError);

  const receivableUpdate = {
    receivables_lyd: parsed.data.receivablesLyd,
    updated_by: current.user.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = openingBalance
    ? await supabase.from("accounting_opening_balances").update(receivableUpdate).eq("id", 1)
    : await supabase.from("accounting_opening_balances").insert({
        id: 1,
        as_of_date: parsed.data.asOfDate,
        cash_lyd: 0,
        bank_lyd: 0,
        receivables_lyd: parsed.data.receivablesLyd,
        supplier_payables_lyd: 0,
        other_liabilities_lyd: 0,
        updated_by: current.user.id,
      });
  if (error) return dbError(error);

  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  revalidatePath("/admin/zakat");
  return { ok: true, message: "تم حفظ إجمالي الذمم المدينة" };
}

export async function saveExternalSale(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "create");
  let items: unknown;
  try {
    items = JSON.parse(str(fd, "items") ?? "");
  } catch {
    return { ok: false, message: "بيانات الأصناف غير مكتملة. أعد مراجعة البيع." };
  }
  const parsed = z.object({
    customerName: z.string().trim().min(3, "اكتب اسم الزبون").max(80),
    customerPhone: libyanPhone,
    customerCity: z.string().trim().min(2, "اكتب مدينة الزبون").max(80),
    paymentMethod: z.enum(["cash", "bank_transfer", "onepay", "lypay"]),
    idempotencyKey: z.string().uuid("معرّف العملية غير صحيح"),
    source: z.enum(["social_page", "in_person"]),
    sourceName: z.string().trim().max(120).optional(),
    saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "أدخل تاريخ البيع"),
    currency: z.enum(["LYD", "USD"]),
    accountId: z.enum([
      "north_africa_bank",
      "national_commercial_bank",
      "cash_lyd",
      "cash_usd",
      "foreign_currency_usd",
    ]),
    items: z.array(z.object({
      productId: z.number().int().positive(),
      variantId: z.number().int().positive().nullable(),
      quantity: z.number().int().positive().max(1_000_000),
      unitPrice: z.number().positive().max(1_000_000_000_000),
      serialNumbers: z.array(z.string().trim().min(1).max(120)),
    })).min(1).max(100),
  }).superRefine((value, context) => {
    if ((value.currency === "LYD" && ["cash_usd", "foreign_currency_usd"].includes(value.accountId))
        || (value.currency === "USD" && !["cash_usd", "foreign_currency_usd"].includes(value.accountId))) {
      context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً بعملة البيع" });
    }
    if (value.paymentMethod === "cash" && !["cash_lyd", "cash_usd"].includes(value.accountId)) {
      context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً نقدياً" });
    }
    if (value.paymentMethod === "bank_transfer" && ["cash_lyd", "cash_usd"].includes(value.accountId)) {
      context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً مصرفياً للتحويل" });
    }
    if (["onepay", "lypay"].includes(value.paymentMethod)
        && (value.currency !== "LYD" || value.accountId !== "north_africa_bank")) {
      context.addIssue({ code: "custom", path: ["accountId"], message: "ون باي ولي باي يُسجلان بالدينار في مصرف شمال أفريقيا" });
    }
    if (value.currency === "LYD" && value.items.some((item) => !Number.isInteger(item.unitPrice))) {
      context.addIssue({ code: "custom", path: ["items"], message: "أدخل أسعار الدينار كأعداد صحيحة" });
    }
    if (value.currency === "USD" && value.items.some((item) => Math.round(item.unitPrice * 100) !== item.unitPrice * 100)) {
      context.addIssue({ code: "custom", path: ["items"], message: "أدخل أسعار الدولار بدقة سنتين كحد أقصى بعد الفاصلة" });
    }
    if (value.items.some((item) => item.serialNumbers.length !== item.quantity)) {
      context.addIssue({ code: "custom", path: ["items"], message: "أدخل رقماً تسلسلياً لكل قطعة بالكمية المسجلة" });
    }
    const serials = value.items.flatMap((item) => item.serialNumbers.map((serial) => serial.trim().toUpperCase()));
    if (new Set(serials).size !== serials.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "لا تكرر الرقم التسلسلي في عملية البيع" });
    }
  }).safeParse({
    customerName: str(fd, "customerName"),
    customerPhone: str(fd, "customerPhone"),
    customerCity: str(fd, "customerCity"),
    paymentMethod: str(fd, "paymentMethod"),
    idempotencyKey: str(fd, "idempotencyKey"),
    source: str(fd, "source"),
    sourceName: str(fd, "sourceName") ?? "",
    saleDate: str(fd, "saleDate"),
    currency: str(fd, "currency"),
    accountId: str(fd, "accountId"),
    items,
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { data: saleData, error: saleDataError } = await supabase.rpc("record_external_sale_with_warranty", {
    p_customer_name: d.customerName,
    p_customer_phone: d.customerPhone,
    p_customer_city: d.customerCity,
    p_payment_method: d.paymentMethod,
    p_idempotency_key: d.idempotencyKey,
    p_source: d.source,
    p_source_name: d.sourceName || "",
    p_sale_date: d.saleDate,
    p_currency: d.currency,
    p_account_id: d.accountId,
    p_items: d.items,
  });
  if (saleDataError) return dbError(saleDataError);
  const saleResult = saleData && typeof saleData === "object" && !Array.isArray(saleData)
    ? saleData as Record<string, unknown>
    : {};
  if (typeof saleResult.warranty_invoice_id !== "string" || typeof saleResult.warranty_invoice_number !== "string") {
    return { ok: false, message: "لم تصل بيانات فاتورة الضمان. أعد المحاولة بنفس العملية ولا تسجل بيعاً جديداً." };
  }
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/treasury/external-sales/new");
  revalidatePath("/admin/reports");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/products");
  revalidatePath("/admin/warranties");
  return {
    ok: true,
    message: "تم تسجيل البيع وإصدار فاتورة الضمان",
    warrantyInvoiceId: saleResult.warranty_invoice_id,
    warrantyInvoiceNumber: saleResult.warranty_invoice_number,
    nextIdempotencyKey: randomUUID(),
  };
}

export async function recordAccountingExpensePayment(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "edit");
  const parsed = expensePaymentSchema.safeParse({
    expenseId: fd.get("expenseId"),
    amountLyd: fd.get("amountLyd"),
    paidOn: str(fd, "paidOn"),
    accountId: str(fd, "accountId"),
    notes: str(fd, "notes"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.rpc("record_accounting_expense_payment_for_account", {
    p_expense_id: d.expenseId,
    p_amount_lyd: d.amountLyd,
    p_paid_on: d.paidOn,
    p_account_id: d.accountId,
    p_notes: d.notes || "",
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting/expenses");
  revalidatePath("/admin/accounting/salaries");
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/zakat");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  return { ok: true, message: "تم تسجيل دفعة المصروف" };
}

export async function saveAccountingOpeningBalances(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { current, supabase } = await getAdminMutationClient("treasury", "edit");
  const parsed = accountingOpeningBalancesSchema.safeParse({
    asOfDate: str(fd, "asOfDate"),
    cashLyd: fd.get("cashLyd"),
    bankLyd: fd.get("bankLyd"),
    receivablesLyd: fd.get("receivablesLyd"),
    supplierPayablesLyd: fd.get("supplierPayablesLyd"),
    otherLiabilitiesLyd: fd.get("otherLiabilitiesLyd"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { error } = await supabase.from("accounting_opening_balances").upsert({
    id: 1,
    as_of_date: d.asOfDate,
    cash_lyd: d.cashLyd,
    bank_lyd: d.bankLyd,
    receivables_lyd: d.receivablesLyd,
    supplier_payables_lyd: d.supplierPayablesLyd,
    other_liabilities_lyd: d.otherLiabilitiesLyd,
    updated_by: current.user.id,
    updated_at: new Date().toISOString(),
  });
  if (error) return dbError(error);
  revalidatePath("/admin/accounting");
  revalidatePath("/admin/zakat");
  return { ok: true, message: "تم حفظ الأرصدة الافتتاحية" };
}

export async function saveZakatAssessment(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("treasury", "edit");
  const parsed = zakatAssessmentSchema.safeParse({
    assessmentDate: str(fd, "assessmentDate"),
    haulStartDate: str(fd, "haulStartDate"),
    nisabLyd: fd.get("nisabLyd"),
    cashLyd: fd.get("cashLyd"),
    bankLyd: fd.get("bankLyd"),
    receivablesLyd: fd.get("receivablesLyd"),
    otherLiabilitiesLyd: fd.get("otherLiabilitiesLyd"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  let haulEndDate: string;
  try {
    haulEndDate = hijriYearAnniversary(d.haulStartDate);
  } catch {
    return { ok: false, message: "تعذر حساب نهاية الحول الهجري من التاريخ المحدد" };
  }
  const { data, error } = await supabase.rpc("calculate_zakat_estimate_hijri", {
    p_assessment_date: d.assessmentDate,
    p_haul_start_date: d.haulStartDate,
    p_haul_end_date: haulEndDate,
    p_nisab_lyd: d.nisabLyd,
    p_cash_lyd: d.cashLyd,
    p_bank_lyd: d.bankLyd,
    p_receivables_lyd: d.receivablesLyd,
    p_other_liabilities_lyd: d.otherLiabilitiesLyd,
  });
  if (error) return dbError(error);
  const result = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
  const amount = Number(result.zakat_due_lyd ?? 0);
  const formattedAmount = new Intl.NumberFormat("ar-LY", { maximumFractionDigits: 0 }).format(amount);
  revalidatePath("/admin/zakat");
  return { ok: true, message: `تم حفظ التقدير · الزكاة التقديرية ${formattedAmount} د.ل · نهاية الحول ${formatDate(haulEndDate)} م` };
}

// ───────────── Categories / brands / banners / coupons / cities (FormData forms) ─────────────
export async function saveCategory(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = categorySchema.safeParse({
    name: str(fd, "name"),
    slug: str(fd, "slug"),
    icon: str(fd, "icon"),
    imagePath: str(fd, "imagePath"),
    parentId: str(fd, "parentId"),
    sortOrder: str(fd, "sortOrder") || 0,
    description: str(fd, "description"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  const { supabase } = await getAdminMutationClient("categories", id ? "edit" : "create");
  const row = { name: d.name, slug: d.slug, icon: d.icon, image_path: d.imagePath || null, parent_id: d.parentId, sort_order: d.sortOrder, description: d.description || null, is_active: d.isActive };
  const { error } = id ? await supabase.from("categories").update(row).eq("id", id) : await supabase.from("categories").insert(row);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: "تم حفظ القسم" };
}

export async function saveBrand(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = brandSchema.safeParse({ name: str(fd, "name"), slug: str(fd, "slug"), logoPath: str(fd, "logoPath"), sortOrder: str(fd, "sortOrder") || 0, isActive: bool(fd, "isActive") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  const { supabase } = await getAdminMutationClient("brands", id ? "edit" : "create");
  let existingLogoPath: string | null = null;
  if (id) {
    const { data: existing, error: lookupError } = await supabase
      .from("brands")
      .select("logo_path")
      .eq("id", id)
      .maybeSingle();
    if (lookupError || !existing) return { ok: false, message: "تعذّر العثور على الماركة." };
    existingLogoPath = existing.logo_path;
  }
  const isUnchangedLogo = Boolean(id && d.logoPath === existingLogoPath);
  if (d.logoPath && !isUnchangedLogo) {
    if (isGeneratedBrandLogoVectorPath(d.logoPath)) {
      const sourcePath = getOriginalBrandLogoPath(d.logoPath);
      const previousSourcePath = getOriginalBrandLogoPath(existingLogoPath);
      if (!sourcePath || sourcePath !== previousSourcePath) {
        return { ok: false, message: "لا يمكن تعيين ملف SVG غير معتمد كشعار. أنشئ معاينة واعتمدها من صفحة الماركات." };
      }
      const { data: svgFile, error: svgError } = await supabase.storage.from("brand-vectors").download(d.logoPath);
      if (svgError || !svgFile || svgFile.size > 1_000_000 || !isSafeGeneratedBrandLogoSvg(await svgFile.text())) {
        return { ok: false, message: "محتوى SVG غير آمن أو غير صالح؛ لم يتغير الشعار." };
      }
    } else if (isBrandRasterStoragePath(d.logoPath)) {
      const { data: imageFile, error: imageError } = await supabase.storage.from("media").download(d.logoPath);
      if (imageError || !imageFile || imageFile.size > 5 * 1024 * 1024
        || !rasterImageMimeType(new Uint8Array(await imageFile.arrayBuffer()))) {
        return { ok: false, message: "ملف الشعار ليس صورة نقطية آمنة؛ لم يتغير الشعار." };
      }
    } else {
      return { ok: false, message: "استخدم صورة نقطية مرفوعة إلى صور الماركات، أو اعتمد SVG من المعاينة." };
    }
  }
  const row = { name: d.name, slug: d.slug, logo_path: d.logoPath || null, sort_order: d.sortOrder, is_active: d.isActive };
  const { error } = id ? await supabase.from("brands").update(row).eq("id", id) : await supabase.from("brands").insert(row);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: "تم حفظ الماركة" };
}

export async function saveBrandLogoVector(input: unknown): Promise<ActionResult> {
  const current = await requireAdmin();
  const parsed = z.object({
    brandId: z.number().int().positive(),
    sourcePath: z.string().min(1).max(500),
    vector: z.unknown(),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "بيانات معاينة الشعار غير صالحة." };
  const { brandId, sourcePath } = parsed.data;
  const vector = validateBrandLogoVector(parsed.data.vector);
  if (!vector || !isBrandRasterStoragePath(sourcePath)) {
    return { ok: false, message: "تعذّر اعتماد هذه المعاينة. أبقينا الشعار الحالي كما هو." };
  }

  const service = createServiceRoleClient(current.user.id);
  const { data: brand, error: lookupError } = await service
    .from("brands")
    .select("logo_path")
    .eq("id", brandId)
    .maybeSingle();
  if (lookupError || !brand?.logo_path) {
    return { ok: false, message: "تعذّر العثور على الشعار الحالي." };
  }
  const originalPath = getOriginalBrandLogoPath(brand.logo_path);
  if (originalPath !== sourcePath) {
    return { ok: false, message: "تغيّر الشعار منذ إنشاء المعاينة. أعد إنشاء المعاينة قبل اعتمادها." };
  }

  const { data: source, error: downloadError } = await service.storage.from("media").download(sourcePath);
  if (downloadError || !source || source.size > 5 * 1024 * 1024) {
    return { ok: false, message: "تعذّر قراءة الصورة الأصلية أو تجاوزت 5 ميغابايت." };
  }
  const sourceBytes = new Uint8Array(await source.arrayBuffer());
  if (!rasterImageMimeType(sourceBytes)) {
    return { ok: false, message: "الملف الأصلي ليس صورة نقطية آمنة؛ لم يتم تغيير الشعار." };
  }

  let svg: string;
  try {
    svg = buildSafeBrandLogoSvg(vector);
  } catch {
    return { ok: false, message: "محتوى SVG غير آمن أو غير صالح؛ لم يتم تغيير الشعار." };
  }
  if (new TextEncoder().encode(svg).byteLength > 1_000_000) {
    return { ok: false, message: "نتيجة SVG كبيرة جداً؛ أبقينا الصورة الأصلية دون تغيير." };
  }

  const vectorPath = createBrandLogoVectorPath(sourcePath, randomUUID());
  const { error: uploadError } = await service.storage.from("brand-vectors").upload(vectorPath, svg, {
    cacheControl: "31536000",
    contentType: "image/svg+xml",
    upsert: false,
  });
  if (uploadError) return { ok: false, message: "تعذّر حفظ نسخة SVG؛ لم يتغير الشعار الحالي." };

  const { data: updated, error: updateError } = await service
    .from("brands")
    .update({ logo_path: vectorPath })
    .eq("id", brandId)
    .eq("logo_path", brand.logo_path)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    await service.storage.from("brand-vectors").remove([vectorPath]);
    return { ok: false, message: "تغيّر الشعار قبل الحفظ؛ لم يتم اعتماد النسخة الجديدة." };
  }

  revalidatePath("/admin/brands");
  refreshStore();
  return { ok: true, message: "اعتمدنا نسخة SVG المتجهية، وبقيت الصورة الأصلية محفوظة للاستعادة." };
}

export async function restoreBrandLogoOriginal(brandId: number): Promise<ActionResult> {
  const current = await requireAdmin();
  if (!Number.isInteger(brandId) || brandId < 1) {
    return { ok: false, message: "رقم الماركة غير صالح." };
  }
  const service = createServiceRoleClient(current.user.id);
  const { data: brand, error: lookupError } = await service
    .from("brands")
    .select("logo_path")
    .eq("id", brandId)
    .maybeSingle();
  if (lookupError || !brand?.logo_path) {
    return { ok: false, message: "تعذّر العثور على شعار الماركة." };
  }
  const originalPath = getOriginalBrandLogoPath(brand.logo_path);
  if (!originalPath || originalPath === brand.logo_path) {
    return { ok: false, message: "لا توجد نسخة SVG مع نسخة أصلية مرتبطة للاستعادة." };
  }
  const { data: source, error: downloadError } = await service.storage.from("media").download(originalPath);
  if (downloadError || !source || source.size > 5 * 1024 * 1024
    || !rasterImageMimeType(new Uint8Array(await source.arrayBuffer()))) {
    return { ok: false, message: "لم نعثر على الصورة الأصلية الآمنة؛ لم يتغير الشعار." };
  }
  const { data: updated, error: updateError } = await service
    .from("brands")
    .update({ logo_path: originalPath })
    .eq("id", brandId)
    .eq("logo_path", brand.logo_path)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return { ok: false, message: "تغيّر الشعار قبل الاستعادة؛ أعد المحاولة." };
  }
  revalidatePath("/admin/brands");
  refreshStore();
  return { ok: true, message: "استعدنا الصورة الأصلية للشعار." };
}

export async function saveBanner(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = bannerSchema.safeParse({
    title: str(fd, "title"),
    subtitle: str(fd, "subtitle"),
    imagePath: str(fd, "imagePath"),
    linkUrl: str(fd, "linkUrl"),
    buttonLabel: str(fd, "buttonLabel"),
    sortOrder: str(fd, "sortOrder") || 0,
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  const { supabase } = await getAdminMutationClient("banners", id ? "edit" : "create");
  const row = {
    title: d.title,
    subtitle: d.subtitle || null,
    image_path: d.imagePath,
    link_url: d.linkUrl || null,
    button_label: d.buttonLabel || null,
    sort_order: d.sortOrder,
    is_active: d.isActive,
  };
  const { error } = id ? await supabase.from("banners").update(row).eq("id", id) : await supabase.from("banners").insert(row);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: "تم حفظ البانر" };
}

export async function saveCoupon(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = couponSchema.safeParse({
    code: str(fd, "code"),
    type: str(fd, "type"),
    value: str(fd, "value"),
    minSubtotal: str(fd, "minSubtotal") || 0,
    maxDiscount: str(fd, "maxDiscount"),
    usageLimit: str(fd, "usageLimit"),
    expiresAt: str(fd, "expiresAt"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.type === "percent" && d.value > 90) return { ok: false, message: "أقصى نسبة خصم 90%" };
  const id = Number(fd.get("id")) || null;
  const row = {
    code: d.code,
    type: d.type,
    value: d.value,
    min_subtotal: d.minSubtotal,
    max_discount: d.maxDiscount,
    usage_limit: d.usageLimit,
    // A plain date means "valid until the end of that day" in Libya (UTC+2).
    expires_at: d.expiresAt ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d.expiresAt) ? `${d.expiresAt}T23:59:59+02:00` : d.expiresAt).toISOString() : null,
    is_active: d.isActive,
  };
  const { supabase } = await getAdminMutationClient("coupons", id ? "edit" : "create");
  const { error } = id ? await supabase.from("coupons").update(row).eq("id", id) : await supabase.from("coupons").insert(row);
  if (error) return dbError(error);
  revalidatePath("/admin/coupons");
  return { ok: true, message: "تم حفظ الكوبون" };
}

export async function saveCity(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const parsed = citySchema.safeParse({
    name: str(fd, "name"),
    region: str(fd, "region"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  const { supabase } = await getAdminMutationClient("cities", id ? "edit" : "create");
  const row = { name: d.name, region: d.region, is_active: d.isActive };
  const { error } = id ? await supabase.from("cities").update(row).eq("id", id) : await supabase.from("cities").insert(row);
  if (error) return dbError(error);
  revalidatePath("/admin/cities");
  revalidatePath("/shipping");
  return { ok: true, message: "تم حفظ المدينة" };
}

const deletable = ["categories", "brands", "banners", "coupons", "cities"] as const;

export async function deleteRow(table: (typeof deletable)[number], id: number): Promise<ActionResult> {
  if (!deletable.includes(table)) return { ok: false, message: "غير مسموح" };
  const moduleByTable: Record<(typeof deletable)[number], AdminPermissionModule> = {
    categories: "categories",
    brands: "brands",
    banners: "banners",
    coupons: "coupons",
    cities: "cities",
  };
  const { supabase } = await getAdminMutationClient(moduleByTable[table], "delete");
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) return dbError(error);
  refreshStore();
  return { ok: true, message: "تم الحذف" };
}

// ───────────── Orders ─────────────
const statuses: OrderStatus[] = ["pending", "confirmed", "rejected", "processing", "shipped", "delivered", "not_delivered"];
const terminalOrderStatuses: OrderStatus[] = ["rejected", "delivered", "not_delivered"];
const allowedOrderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "rejected"],
  confirmed: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered", "not_delivered"],
  rejected: [],
  delivered: [],
  not_delivered: [],
};

export async function updateOrder(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "") as (typeof statuses)[number];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !statuses.includes(status)) {
    return { ok: false, message: "الطلب أو الحالة غير صحيحة" };
  }
  const trackingNumber = String(fd.get("trackingNumber") ?? "").trim() || null;
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id,order_number,customer_name,phone,status,payment_method,payment_currency,payment_total")
    .eq("id", id)
    .maybeSingle();
  if (orderError) return dbError(orderError);
  if (!order) return { ok: false, message: "الطلب غير موجود" };
  if (status !== order.status && !allowedOrderTransitions[order.status].includes(status)) {
    return { ok: false, message: "الانتقال غير مسموح؛ استخدم الإجراء التالي المتاح للطلب" };
  }
  const rejectionReason = status === "rejected" ? "المنتج المطلوب غير متوفر حالياً" : null;
  let error: { code?: string; message: string } | null = null;
  if (status === "processing" && order.status === "confirmed") {
    let assignments: unknown;
    try {
      assignments = JSON.parse(String(fd.get("serialsJson") ?? ""));
    } catch {
      return { ok: false, message: "أدخل الأرقام التسلسلية لكل قطعة قبل تجهيز الطلب" };
    }
    const parsedAssignments = z.array(z.object({
      itemId: z.number().int().positive(),
      serialNumbers: z.array(z.string().trim().min(1).max(120)),
    })).min(1).safeParse(assignments);
    if (!parsedAssignments.success) return { ok: false, message: "أدخل رقماً تسلسلياً صحيحاً لكل قطعة" };
    const result = await supabase.rpc("prepare_order_with_warranty_serials", {
      p_order_id: id,
      p_assignments: parsedAssignments.data,
    });
    error = result.error;
  } else if (status === "delivered" && order.status === "shipped") {
    let assignments: unknown;
    try {
      assignments = JSON.parse(String(fd.get("serialsJson") ?? "[]"));
    } catch {
      return { ok: false, message: "أدخل الأرقام التسلسلية لكل قطعة قبل تأكيد التسليم" };
    }
    const parsedAssignments = z.array(z.object({
      itemId: z.number().int().positive(),
      serialNumbers: z.array(z.string().trim().min(1).max(120)),
    })).safeParse(assignments);
    if (!parsedAssignments.success) return { ok: false, message: "أدخل رقماً تسلسلياً صحيحاً لكل قطعة" };
    const result = await supabase.rpc("deliver_order_with_warranty_serials", {
      p_order_id: id,
      p_assignments: parsedAssignments.data,
    });
    error = result.error;
  } else {
    const result = await supabase.from("orders")
      .update({ status, tracking_number: trackingNumber, rejection_reason: rejectionReason })
      .eq("id", id);
    error = result.error;
  }
  if (error) return dbError(error);
  revalidatePath("/admin", "layout");
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/warranties");

  let whatsappUrl: string | undefined;
  if (status !== order.status && !terminalOrderStatuses.includes(status)) {
    whatsappUrl = customerWhatsAppLink(order.phone, orderStatusMessage({
      order_number: order.order_number,
      payment_method: order.payment_method,
      payment_currency: order.payment_currency,
      payment_total: order.payment_total,
      status,
       tracking_number: trackingNumber,
      rejection_reason: rejectionReason,
    }));
  }
  return {
    ok: true,
    message: status === order.status
      ? "تم حفظ بيانات الطلب."
      : terminalOrderStatuses.includes(status)
        ? "تم تحديث الحالة نهائياً، ولا يمكن تغييرها لاحقاً."
        : "تم تحديث الحالة؛ افتح واتساب لإرسال الإشعار للعميل.",
    whatsappUrl,
    updatedStatus: status,
  };
}

export async function saveOrderWarrantySerials(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false, message: "رقم الطلب غير صحيح" };
  }
  let assignments: unknown;
  try {
    assignments = JSON.parse(String(fd.get("serialsJson") ?? ""));
  } catch {
    return { ok: false, message: "أدخل الأرقام التسلسلية لكل قطعة" };
  }
  const parsedAssignments = z.array(z.object({
    itemId: z.number().int().positive(),
    serialNumbers: z.array(z.string().trim().min(1).max(120)),
  })).min(1).safeParse(assignments);
  if (!parsedAssignments.success) return { ok: false, message: "أدخل رقماً تسلسلياً صحيحاً لكل قطعة" };

  const { error } = await supabase.rpc("save_order_warranty_serials", {
    p_order_id: id,
    p_assignments: parsedAssignments.data,
  });
  if (error) return dbError(error);
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
  return { ok: true, message: "تم حفظ الأرقام التسلسلية للطلب" };
}

export async function confirmOrderPaymentReceived(orderId: string): Promise<ActionResult> {
  const { supabase } = await getAdminMutationClient("orders", "edit");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return { ok: false, message: "رقم الطلب غير صحيح" };
  }
  const { data, error } = await supabase.rpc("confirm_order_payment_received", { p_order_id: orderId });
  if (error) return dbError(error);
  const result = data as { already_received?: boolean } | null;
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/treasury");
  revalidatePath("/admin/reports");
  return {
    ok: true,
    message: result?.already_received
      ? "سبق تأكيد استلام التحويل؛ لم يُضف إلى الرصيد مرة أخرى."
      : "تم تأكيد استلام التحويل وإضافته مرة واحدة إلى مصرف شمال أفريقيا.",
  };
}
