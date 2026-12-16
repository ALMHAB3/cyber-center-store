"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { editInventoryReceipt, getShipmentProductVariants } from "@/app/actions/admin";
import { SearchableSelect, type SearchableOption } from "@/components/admin/accounting/searchable-select";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { Panel } from "@/components/admin/ui";
import { toast } from "@/components/ui/toaster";
import { createClient } from "@/lib/supabase/client";

type InvoiceAttachmentDraft = {
  path: string;
  fileName: string;
  contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  fileSize: number;
};

const INVOICE_FILE_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
const MAX_INVOICE_FILES = 10;
const MAX_INVOICE_FILE_BYTES = 15 * 1024 * 1024;

type EditLine = {
  productId: string;
  variantId: string;
  variantLabel: string;
  quantity: string;
  unitCostUsd: string;
};

type VariantOption = {
  id: number;
  colorName: string;
  colorHex: string;
  imagePath: string;
  stock: number;
  sku: string | null;
};

export function EditPurchaseReceiptForm({
  receiptId,
  supplierId: initialSupplierId,
  suppliers,
  products,
  invoiceRef: initialInvoiceRef,
  receivedOn: initialReceivedOn,
  shippingCostUsd: initialShippingCostUsd,
  customsCostUsd: initialCustomsCostUsd,
  notes: initialNotes,
  items: initialItems,
  attachments,
  exchangeRate,
  paidTotalLyd,
  lockNotice,
  legacyCurrency,
}: {
  receiptId: string;
  supplierId: number;
  suppliers: SearchableOption[];
  products: SearchableOption[];
  invoiceRef: string;
  receivedOn: string;
  shippingCostUsd: number;
  customsCostUsd: number;
  notes: string;
  items: (EditLine & { productName: string })[];
  attachments: { fileName: string; signedUrl: string | null }[];
  exchangeRate: number;
  paidTotalLyd: number;
  lockNotice: string | null;
  legacyCurrency: boolean;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(editInventoryReceipt, null);
  const [supplierId, setSupplierId] = useState(String(initialSupplierId));
  const [invoiceRef, setInvoiceRef] = useState(initialInvoiceRef);
  const [receivedOn, setReceivedOn] = useState(initialReceivedOn);
  const [shippingCostUsd, setShippingCostUsd] = useState(String(initialShippingCostUsd));
  const [customsCostUsd, setCustomsCostUsd] = useState(String(initialCustomsCostUsd));
  const [notes, setNotes] = useState(initialNotes);
  const [lines, setLines] = useState<EditLine[]>(initialItems.map((item) => ({
    productId: item.productId,
    variantId: item.variantId,
    variantLabel: item.variantLabel,
    quantity: item.quantity,
    unitCostUsd: item.unitCostUsd,
  })));
  const [variantsByProduct, setVariantsByProduct] = useState<Record<string, VariantOption[]>>({});
  const [loadingVariants, setLoadingVariants] = useState<string[]>([]);
  const [variantErrors, setVariantErrors] = useState<Record<string, boolean>>({});
  const [invoiceAttachments, setInvoiceAttachments] = useState<InvoiceAttachmentDraft[]>([]);
  const [uploadingInvoices, setUploadingInvoices] = useState(false);
  const [invoiceUploadError, setInvoiceUploadError] = useState<string | null>(null);
  const invoiceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state?.ok) return;
    toast(state.message);
    router.replace("/admin/accounting/purchases");
  }, [router, state]);

  async function loadVariants(productId: string) {
    if (!productId || variantsByProduct[productId] || loadingVariants.includes(productId)) return;
    setLoadingVariants((current) => [...current, productId]);
    setVariantErrors((current) => ({ ...current, [productId]: false }));
    try {
      const result = await getShipmentProductVariants(Number(productId));
      if (!result.ok) {
        setVariantErrors((current) => ({ ...current, [productId]: true }));
        return;
      }
      setVariantsByProduct((current) => ({ ...current, [productId]: result.variants }));
    } catch {
      setVariantErrors((current) => ({ ...current, [productId]: true }));
    } finally {
      setLoadingVariants((current) => current.filter((id) => id !== productId));
    }
  }

  async function handleInvoiceFiles(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!selectedFiles.length) return;
    setInvoiceUploadError(null);
    if (attachments.length + invoiceAttachments.length + selectedFiles.length > MAX_INVOICE_FILES) {
      setInvoiceUploadError("الحد الأقصى 10 ملفات للفاتورة.");
      return;
    }
    setUploadingInvoices(true);
    const client = createClient();
    const uploaded: InvoiceAttachmentDraft[] = [];
    for (const file of selectedFiles) {
      const extension = INVOICE_FILE_TYPES[file.type as keyof typeof INVOICE_FILE_TYPES];
      if (!extension || file.size <= 0 || file.size > MAX_INVOICE_FILE_BYTES) {
        setInvoiceUploadError("ارفع PDF أو صورة JPG أو PNG أو WebP بحجم لا يتجاوز 15 ميغابايت.");
        if (uploaded.length) await client.storage.from("supplier-invoices").remove(uploaded.map((item) => item.path));
        setUploadingInvoices(false);
        return;
      }
      const path = `receipts/edit-${receiptId}/${crypto.randomUUID()}.${extension}`;
      const { error } = await client.storage.from("supplier-invoices").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) {
        setInvoiceUploadError("تعذر رفع ملف الفاتورة. تحقق من الاتصال ثم حاول مجدداً.");
        if (uploaded.length) await client.storage.from("supplier-invoices").remove(uploaded.map((item) => item.path));
        setUploadingInvoices(false);
        return;
      }
      uploaded.push({
        path,
        fileName: file.name.slice(0, 240),
        contentType: file.type as InvoiceAttachmentDraft["contentType"],
        fileSize: file.size,
      });
    }
    setInvoiceAttachments((current) => [...current, ...uploaded]);
    setUploadingInvoices(false);
  }

  async function removeNewAttachment(path: string) {
    setInvoiceUploadError(null);
    const { error } = await createClient().storage.from("supplier-invoices").remove([path]);
    if (error) {
      setInvoiceUploadError("تعذر حذف الملف الجديد؛ أعد المحاولة قبل حفظ الفاتورة.");
      return;
    }
    setInvoiceAttachments((current) => current.filter((attachment) => attachment.path !== path));
  }

  function selectProduct(index: number, productId: string) {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index
      ? { ...line, productId, variantId: "", variantLabel: "" }
      : line));
    if (productId) void loadVariants(productId);
  }

  const itemsJson = JSON.stringify(lines.map((line) => ({
    productId: line.productId ? Number(line.productId) : null,
    variantId: line.variantId ? Number(line.variantId) : null,
    quantity: line.quantity.trim() ? Number(line.quantity) : null,
    unitCostUsd: line.unitCostUsd.trim() ? Number(line.unitCostUsd) : null,
  })));
  const invoiceAttachmentsJson = JSON.stringify(invoiceAttachments);
  const totalUsd = lines.reduce((total, line) => (
    total + (Number(line.quantity) || 0) * (Number(line.unitCostUsd) || 0)
  ), (Number(shippingCostUsd) || 0) + (Number(customsCostUsd) || 0));
  const estimatedTotalLyd = lines.reduce((total, line) => (
    total + (Number(line.quantity) || 0) * Math.round((Number(line.unitCostUsd) || 0) * exchangeRate)
  ), Math.round((Number(shippingCostUsd) || 0) * exchangeRate) + Math.round((Number(customsCostUsd) || 0) * exchangeRate));
  const itemsLocked = Boolean(lockNotice);
  const belowPaidTotal = !itemsLocked && estimatedTotalLyd < paidTotalLyd;

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="receiptId" value={receiptId} />
      <input type="hidden" name="itemsJson" value={itemsJson} readOnly />
      <input type="hidden" name="invoiceAttachmentsJson" value={invoiceAttachmentsJson} readOnly />
      {itemsLocked && (
        <>
          <input type="hidden" name="receivedOn" value={receivedOn} />
          <input type="hidden" name="shippingCostUsd" value={shippingCostUsd} />
          <input type="hidden" name="customsCostUsd" value={customsCostUsd} />
        </>
      )}

      {lockNotice && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm" role="status">
          {lockNotice}
        </div>
      )}

      <Panel title="بيانات الفاتورة">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="المورد" htmlFor="edit-receipt-supplier">
            <SearchableSelect
              id="edit-receipt-supplier"
              name="supplierId"
              value={supplierId}
              options={suppliers}
              onChange={setSupplierId}
              placeholder="ابحث عن المورد"
              required
              disabled={itemsLocked}
            />
          </Field>
          <Field label="رقم الفاتورة" htmlFor="edit-receipt-invoice">
            <Input
              id="edit-receipt-invoice"
              name="invoiceRef"
              value={invoiceRef}
              onChange={(event) => setInvoiceRef(event.target.value)}
              maxLength={120}
            />
          </Field>
          <Field label="تاريخ الاستلام" htmlFor="edit-receipt-date">
            <Input
              id="edit-receipt-date"
              name="receivedOn"
              type="date"
              value={receivedOn}
              onChange={(event) => setReceivedOn(event.target.value)}
              required
              dir="ltr"
              disabled={itemsLocked}
            />
          </Field>
          <Field label="سعر الصرف المستخدم">
            <p className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm">
              {legacyCurrency
                ? `تقدير العرض: 1$ = ${exchangeRate.toLocaleString("ar-LY")} د.ل · بيانات الفاتورة الأصلية بالدينار`
                : `1$ = ${exchangeRate.toLocaleString("ar-LY")} د.ل · لا يتغير عند تعديل الفاتورة`}
            </p>
          </Field>
          <Field label="تكلفة الشحن بالدولار" htmlFor="edit-receipt-shipping">
            <Input
              id="edit-receipt-shipping"
              name="shippingCostUsd"
              type="number"
              min="0"
              step="0.01"
              value={shippingCostUsd}
              onChange={(event) => setShippingCostUsd(event.target.value)}
              required
              dir="ltr"
              disabled={itemsLocked}
            />
          </Field>
          <Field label="الجمارك والتخليص بالدولار" htmlFor="edit-receipt-customs">
            <Input
              id="edit-receipt-customs"
              name="customsCostUsd"
              type="number"
              min="0"
              step="0.01"
              value={customsCostUsd}
              onChange={(event) => setCustomsCostUsd(event.target.value)}
              required
              dir="ltr"
              disabled={itemsLocked}
            />
          </Field>
          <Field label="الملاحظات" htmlFor="edit-receipt-notes" className="sm:col-span-2">
            <Textarea
              id="edit-receipt-notes"
              name="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={1000}
            />
          </Field>
        </div>
      </Panel>

      <Panel title="أصناف الفاتورة" actions={!itemsLocked ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={lines.length >= 100}
          onClick={() => setLines((current) => [...current, {
            productId: "",
            variantId: "",
            variantLabel: "",
            quantity: "1",
            unitCostUsd: "0",
          }])}
        >
          <Plus size={14} aria-hidden /> إضافة صنف
        </Button>
      ) : null}>
        <div className="flex flex-col gap-3 p-4">
          {lines.map((line, index) => {
            const variants = variantsByProduct[line.productId] ?? [];
            const currentVariantExists = variants.some((variant) => String(variant.id) === line.variantId);
            return (
              <section key={`receipt-line-${index}`} className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold">الصنف {index + 1}</h3>
                  {!itemsLocked && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`حذف الصنف ${index + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}
                    >
                      <X size={16} aria-hidden />
                    </Button>
                  )}
                </div>
                <Field label="المنتج" htmlFor={`edit-receipt-product-${index}`}>
                  <SearchableSelect
                    id={`edit-receipt-product-${index}`}
                    name={`product-${index}`}
                    value={line.productId}
                    options={products}
                    onChange={(value) => selectProduct(index, value)}
                    placeholder="ابحث بالاسم أو SKU"
                    required
                    disabled={itemsLocked}
                  />
                </Field>
                {loadingVariants.includes(line.productId) && <p className="text-xs text-muted">جارٍ تحميل ألوان المنتج…</p>}
                {variantErrors[line.productId] && <p className="text-xs text-danger" role="alert">تعذر تحميل ألوان المنتج.</p>}
                {line.variantId && !currentVariantExists && (
                  <Field label="اللون المسجل في الفاتورة">
                    <p className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm">
                      {line.variantLabel || "لون محفوظ"}
                    </p>
                  </Field>
                )}
                {variants.length > 0 && (
                  <Field label="اللون" htmlFor={`edit-receipt-variant-${index}`}>
                    <Select
                      id={`edit-receipt-variant-${index}`}
                      value={line.variantId}
                      onChange={(event) => {
                        const variant = variants.find((option) => String(option.id) === event.target.value);
                        setLines((current) => current.map((currentLine, lineIndex) => lineIndex === index
                          ? { ...currentLine, variantId: event.target.value, variantLabel: variant?.colorName ?? "" }
                          : currentLine));
                      }}
                      disabled={itemsLocked}
                    >
                      <option value="">مخزون عام بدون لون</option>
                      {line.variantId && !currentVariantExists && <option value={line.variantId}>{line.variantLabel}</option>}
                      {variants.map((variant) => (
                        <option key={variant.id} value={variant.id}>{variant.colorName} · متاح {variant.stock} قطعة</option>
                      ))}
                    </Select>
                  </Field>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="عدد القطع" htmlFor={`edit-receipt-quantity-${index}`}>
                    <Input
                      id={`edit-receipt-quantity-${index}`}
                      type="number"
                      min="1"
                      max="1000000"
                      step="1"
                      value={line.quantity}
                      onChange={(event) => setLines((current) => current.map((currentLine, lineIndex) => lineIndex === index
                        ? { ...currentLine, quantity: event.target.value }
                        : currentLine))}
                      required
                      dir="ltr"
                      disabled={itemsLocked}
                    />
                  </Field>
                  <Field label="تكلفة القطعة بالدولار" htmlFor={`edit-receipt-cost-${index}`}>
                    <Input
                      id={`edit-receipt-cost-${index}`}
                      type="number"
                      min="0"
                      max="1000000"
                      step="0.01"
                      value={line.unitCostUsd}
                      onChange={(event) => setLines((current) => current.map((currentLine, lineIndex) => lineIndex === index
                        ? { ...currentLine, unitCostUsd: event.target.value }
                        : currentLine))}
                      required
                      dir="ltr"
                      disabled={itemsLocked}
                    />
                  </Field>
                </div>
              </section>
            );
          })}
        </div>
      </Panel>

      <Panel title="ملفات الفاتورة الأصلية">
        <div className="p-4">
          {attachments.length ? (
            <ul className="space-y-2 text-sm">
              {attachments.map((attachment, index) => (
                <li key={`${attachment.fileName}-${index}`}>
                  {attachment.signedUrl ? (
                    <a href={attachment.signedUrl} target="_blank" rel="noopener noreferrer" className="text-primary-strong underline">
                      {attachment.fileName}
                    </a>
                  ) : <span className="text-muted">{attachment.fileName} · تعذر إنشاء رابط مؤقت</span>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">لا توجد ملفات مرفقة.</p>}
          {invoiceAttachments.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm">
              {invoiceAttachments.map((attachment) => (
                <li key={attachment.path} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2">
                  <span className="truncate">{attachment.fileName} · ملف جديد</span>
                  <Button type="button" variant="ghost" size="sm" disabled={pending || uploadingInvoices} onClick={() => void removeNewAttachment(attachment.path)}>
                    <X size={14} aria-hidden /> إزالة
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Field label="إضافة ملفات للفاتورة" htmlFor="edit-invoice-files" className="mt-4">
            <Input
              ref={invoiceInputRef}
              id="edit-invoice-files"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => void handleInvoiceFiles(event)}
              disabled={uploadingInvoices || pending || attachments.length + invoiceAttachments.length >= MAX_INVOICE_FILES}
            />
          </Field>
          {uploadingInvoices && <p className="mt-2 flex items-center gap-2 text-xs text-muted"><Loader2 size={14} className="animate-spin" aria-hidden /> جارٍ رفع الملفات…</p>}
          {invoiceUploadError && <p className="mt-2 text-xs text-danger" role="alert">{invoiceUploadError}</p>}
          <p className="mt-2 text-xs text-muted">الملفات الموجودة تبقى محفوظة؛ يمكنك إضافة ملفات جديدة بحد إجمالي 10 ملفات.</p>
        </div>
      </Panel>

      <div className="rounded-xl bg-surface-2 p-4 text-sm">
        <p className="font-semibold">الإجمالي المحسوب: <span className="num">{formatUsd(totalUsd)}</span></p>
        <p className="mt-1 text-xs text-muted">
          تكلفة الدولار تحفظ كما أدخلتها دون تقريب؛ ≈ {formatPrice(estimatedTotalLyd)} هو تحويل تقريبي للدينار بسعر الصرف المحفوظ. المدفوع للمورد: {formatPrice(paidTotalLyd)}.
        </p>
        {belowPaidTotal && <p className="mt-2 text-sm font-semibold text-danger">الإجمالي أقل من المدفوع؛ زد التكلفة قبل الحفظ.</p>}
      </div>

      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending || uploadingInvoices || belowPaidTotal}>
          {pending ? "جارٍ حفظ التعديل…" : "حفظ تعديل الفاتورة"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>إلغاء</Button>
      </div>
    </form>
  );
}
