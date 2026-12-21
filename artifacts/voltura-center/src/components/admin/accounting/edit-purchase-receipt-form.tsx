"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import {
  correctInventoryReceiptFinancialsOnce,
  editInventoryReceipt,
  getShipmentProductVariants,
} from "@/app/actions/admin";
import { SearchableSelect, type SearchableOption } from "@/components/admin/accounting/searchable-select";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { formatSupplierInvoiceAmount, invoiceUnitToUsd, type SupplierInvoiceCurrency } from "@/lib/supplier-invoice-currency";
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
  unitCostInvoice: string;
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
  invoiceCurrency: initialInvoiceCurrency,
  invoiceExchangeRate: initialInvoiceExchangeRate,
  notes: initialNotes,
  items: initialItems,
  attachments,
  exchangeRate,
  paidTotalLyd,
  lockNotice,
  correctionMode,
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
  invoiceCurrency: SupplierInvoiceCurrency;
  invoiceExchangeRate: number;
  notes: string;
  items: (EditLine & { productName: string })[];
  attachments: { fileName: string; signedUrl: string | null }[];
  exchangeRate: number;
  paidTotalLyd: number;
  lockNotice: string | null;
  correctionMode: boolean;
  legacyCurrency: boolean;
}) {
  const router = useRouter();
  const action = correctionMode ? correctInventoryReceiptFinancialsOnce : editInventoryReceipt;
  const [state, formAction, pending] = useActionState(action, null);
  const [supplierId, setSupplierId] = useState(String(initialSupplierId));
  const [invoiceRef, setInvoiceRef] = useState(initialInvoiceRef);
  const [receivedOn, setReceivedOn] = useState(initialReceivedOn);
  const [shippingCostUsd, setShippingCostUsd] = useState(String(initialShippingCostUsd));
  const [customsCostUsd, setCustomsCostUsd] = useState(String(initialCustomsCostUsd));
  const [invoiceCurrency, setInvoiceCurrency] = useState<SupplierInvoiceCurrency>(initialInvoiceCurrency);
  const [invoiceExchangeRate, setInvoiceExchangeRate] = useState(String(initialInvoiceExchangeRate));
  const [notes, setNotes] = useState(initialNotes);
  const [lines, setLines] = useState<EditLine[]>(initialItems.map((item) => ({
    productId: item.productId,
    variantId: item.variantId,
    variantLabel: item.variantLabel,
    quantity: item.quantity,
    unitCostInvoice: item.unitCostInvoice,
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

  function changeInvoiceCurrency(nextCurrency: SupplierInvoiceCurrency) {
    if (nextCurrency === invoiceCurrency) return;
    if (invoiceCurrency === "CNY" && Number(invoiceExchangeRate) > 0) {
      setLines((current) => current.map((line) => {
        const amount = Number(line.unitCostInvoice);
        return Number.isFinite(amount)
          ? { ...line, unitCostInvoice: invoiceUnitToUsd(amount, "CNY", Number(invoiceExchangeRate)).toFixed(2) }
          : line;
      }));
    } else if (nextCurrency === "CNY") {
      setLines((current) => current.map((line) => ({ ...line, unitCostInvoice: "" })));
      setInvoiceExchangeRate("");
    } else {
      setLines((current) => current.map((line) => ({ ...line, unitCostInvoice: "" })));
    }
    setInvoiceCurrency(nextCurrency);
  }

  const itemsJson = JSON.stringify(lines.map((line) => ({
    productId: line.productId ? Number(line.productId) : null,
    variantId: line.variantId ? Number(line.variantId) : null,
    quantity: line.quantity.trim() ? Number(line.quantity) : null,
    unitCostInvoice: line.unitCostInvoice.trim() ? Number(line.unitCostInvoice) : null,
  })));
  const invoiceAttachmentsJson = JSON.stringify(invoiceAttachments);
  const totalUsd = lines.reduce((total, line) => (
    total + (Number(line.quantity) || 0) * invoiceUnitToUsd(
      Number(line.unitCostInvoice) || 0,
      invoiceCurrency,
      Number(invoiceExchangeRate) || 0,
    )
  ), (Number(shippingCostUsd) || 0) + (Number(customsCostUsd) || 0));
  const estimatedTotalLyd = lines.reduce((total, line) => (
    total + (Number(line.quantity) || 0) * Math.round(invoiceUnitToUsd(
      Number(line.unitCostInvoice) || 0,
      invoiceCurrency,
      Number(invoiceExchangeRate) || 0,
    ) * exchangeRate)
  ), Math.round((Number(shippingCostUsd) || 0) * exchangeRate) + Math.round((Number(customsCostUsd) || 0) * exchangeRate));
  const invoiceTotalOriginal = lines.reduce(
    (total, line) => total + (Number(line.quantity) || 0) * (Number(line.unitCostInvoice) || 0),
    0,
  );
  const ordinaryReadOnly = Boolean(lockNotice);
  const itemStructureLocked = ordinaryReadOnly || correctionMode;
  const financialFieldsLocked = ordinaryReadOnly && !correctionMode;
  const belowPaidTotal = !financialFieldsLocked && estimatedTotalLyd < paidTotalLyd;

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="receiptId" value={receiptId} />
      <input type="hidden" name="itemsJson" value={itemsJson} readOnly />
      <input type="hidden" name="invoiceAttachmentsJson" value={invoiceAttachmentsJson} readOnly />
      {ordinaryReadOnly && !correctionMode && (
        <>
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="receivedOn" value={receivedOn} />
          <input type="hidden" name="shippingCostUsd" value={shippingCostUsd} />
          <input type="hidden" name="customsCostUsd" value={customsCostUsd} />
          <input type="hidden" name="invoiceCurrency" value={invoiceCurrency} />
          <input type="hidden" name="invoiceExchangeRate" value={invoiceExchangeRate} />
        </>
      )}

      {lockNotice && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm" role="status">
          {lockNotice}
        </div>
      )}
      {correctionMode && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm leading-6" role="status">
          هذا تصحيح مالي لمرة واحدة لهذه الشحنة. يمكنك تعديل التكاليف فقط؛ المورد والمنتجات والكميات والتاريخ ثابتة، ولا يمكن التصحيح بعد خروج أي قطعة من المخزون.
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
              disabled={itemStructureLocked}
            />
          </Field>
          <Field label="رقم الفاتورة" htmlFor="edit-receipt-invoice">
            <Input
              id="edit-receipt-invoice"
              name="invoiceRef"
              value={invoiceRef}
              onChange={(event) => setInvoiceRef(event.target.value)}
              maxLength={120}
              disabled={correctionMode}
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
              disabled={itemStructureLocked}
            />
          </Field>
          <Field label="سعر الصرف المستخدم">
            <p className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm">
              {legacyCurrency
                ? `تقدير العرض: 1$ = ${exchangeRate.toLocaleString("ar-LY")} د.ل · بيانات الفاتورة الأصلية بالدينار`
                : `1$ = ${exchangeRate.toLocaleString("ar-LY")} د.ل · لا يتغير عند تعديل الفاتورة`}
            </p>
          </Field>
          <Field label="عملة فاتورة البضائع" htmlFor="edit-receipt-currency">
            <Select
              id="edit-receipt-currency"
              name={financialFieldsLocked ? undefined : "invoiceCurrency"}
              value={invoiceCurrency}
              onChange={(event) => changeInvoiceCurrency(event.target.value as SupplierInvoiceCurrency)}
              disabled={financialFieldsLocked}
            >
              <option value="USD">دولار أمريكي</option>
              <option value="CNY">يوان صيني</option>
            </Select>
            <p className="mt-1 text-xs text-muted">عند التحويل من الدولار إلى اليوان أدخل سعر الصرف ثم أعد إدخال تكلفة القطعة.</p>
          </Field>
          {invoiceCurrency === "CNY" ? (
            <Field label="كم يواناً يساوي 1 دولار؟" htmlFor="edit-receipt-cny-rate">
              <Input
                id="edit-receipt-cny-rate"
                name={financialFieldsLocked ? undefined : "invoiceExchangeRate"}
                type="number"
                min="0.000001"
                max="1000000"
                step="0.000001"
                value={invoiceExchangeRate}
                onChange={(event) => setInvoiceExchangeRate(event.target.value)}
                dir="ltr"
                required
                disabled={financialFieldsLocked}
              />
            </Field>
          ) : (
            !financialFieldsLocked && <input type="hidden" name="invoiceExchangeRate" value="1" />
          )}
          {financialFieldsLocked && (
            <>
              <input type="hidden" name="invoiceCurrency" value={invoiceCurrency} />
              {invoiceCurrency === "CNY" && <input type="hidden" name="invoiceExchangeRate" value={invoiceExchangeRate} />}
            </>
          )}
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
              disabled={financialFieldsLocked}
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
              disabled={financialFieldsLocked}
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
              disabled={correctionMode}
            />
          </Field>
        </div>
      </Panel>

      <Panel title={correctionMode ? "تكلفة أصناف الشحنة" : "أصناف الفاتورة"} actions={!itemStructureLocked ? (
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
            unitCostInvoice: "0",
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
                  {!itemStructureLocked && (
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
                    disabled={itemStructureLocked}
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
                      disabled={itemStructureLocked}
                    >
                      <option value="">المخزون العام</option>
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
                      disabled={itemStructureLocked}
                    />
                  </Field>
                  <Field
                    label={`تكلفة القطعة بال${invoiceCurrency === "CNY" ? "يوان" : "دولار"}`}
                    htmlFor={`edit-receipt-cost-${index}`}
                  >
                    <Input
                      id={`edit-receipt-cost-${index}`}
                      type="number"
                      min="0"
                      max="1000000"
                      step="0.01"
                      value={line.unitCostInvoice}
                      onChange={(event) => setLines((current) => current.map((currentLine, lineIndex) => lineIndex === index
                        ? { ...currentLine, unitCostInvoice: event.target.value }
                        : currentLine))}
                      required
                      dir="ltr"
                      disabled={financialFieldsLocked}
                    />
                  </Field>
                </div>
              </section>
            );
          })}
        </div>
      </Panel>

      {!correctionMode && (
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
      )}

      <div className="rounded-xl bg-surface-2 p-4 text-sm">
        <p>قيمة فاتورة البضائع: <bdi dir="ltr" className="num font-semibold">{formatSupplierInvoiceAmount(invoiceTotalOriginal, invoiceCurrency)}</bdi></p>
        {invoiceCurrency === "CNY" && (
          <p className="mt-1 text-xs text-muted">
            سعر التحويل المحفوظ: 1 دولار = {Number(invoiceExchangeRate || 0).toLocaleString("ar-LY")} يوان
          </p>
        )}
        <p className="font-semibold">الإجمالي المحسوب: <span className="num">{formatUsd(totalUsd)}</span></p>
        <p className="mt-1 text-xs text-muted">
          يحوّل النظام تكلفة كل قطعة إلى أقرب سنت. الشحن والجمارك بالدولار، والدفعات بالدولار أو الدينار. ≈ {formatPrice(estimatedTotalLyd)} بسعر الصرف المحفوظ. المدفوع: {formatPrice(paidTotalLyd)}.
        </p>
        {belowPaidTotal && <p className="mt-2 text-sm font-semibold text-danger">الإجمالي أقل من المدفوع؛ زد التكلفة قبل الحفظ.</p>}
      </div>

      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending || uploadingInvoices || belowPaidTotal}>
          {pending
            ? correctionMode ? "جارٍ حفظ التصحيح…" : "جارٍ حفظ التعديل…"
            : correctionMode ? "حفظ التصحيح المالي مرة واحدة" : "حفظ تعديل الفاتورة"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>إلغاء</Button>
      </div>
    </form>
  );
}
