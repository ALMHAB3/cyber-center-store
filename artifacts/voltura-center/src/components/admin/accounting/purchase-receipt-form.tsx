"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import Image from "next/image";
import { FileText, Loader2, X } from "lucide-react";
import { createIncomingShipment, getShipmentProductVariants, removeTemporarySupplierInvoice } from "@/app/actions/admin";
import { createClient } from "@/lib/supabase/client";
import {
  emptyShipmentProductDraft,
  ShipmentProductFields,
  type ShipmentProductDraft,
  type ShipmentProductOption,
} from "@/components/admin/accounting/shipment-product-fields";
import { formatUsd } from "@/lib/currency";
import { formatPrice } from "@/lib/format";
import { formatSupplierInvoiceAmount, invoiceUnitToUsd, type SupplierInvoiceCurrency } from "@/lib/supplier-invoice-currency";
import { imageUrl } from "@/lib/images";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SearchableSelect, type SearchableOption } from "@/components/admin/accounting/searchable-select";

type SupplierOption = { id: number; name: string; phone?: string | null };
type ProductOption = { id: number; name: string; sku: string | null; stock: number };
type VariantOption = { id: number; colorName: string; colorHex: string; imagePath: string; stock: number; sku: string | null };
type ReceiptLine = {
  mode: "existing" | "new";
  productId: string;
  variantId: string;
  newProduct: ShipmentProductDraft;
  quantity: string;
  unitCostInvoice: string;
};
type InvoiceAttachmentDraft = {
  path: string;
  fileName: string;
  contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  fileSize: number;
};

const MAX_INVOICE_FILES = 10;
const MAX_INVOICE_FILE_BYTES = 15 * 1024 * 1024;
const INVOICE_FILE_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

const emptyLine = (mode: ReceiptLine["mode"], categoryId = ""): ReceiptLine => ({
  mode,
  productId: "",
  variantId: "",
  newProduct: emptyShipmentProductDraft(categoryId),
  quantity: "1",
  unitCostInvoice: "",
});

export function PurchaseReceiptForm({
  suppliers,
  products,
  categories,
  brands,
  rate,
  initialIdempotencyKey,
}: {
  suppliers: SupplierOption[];
  products: ProductOption[];
  categories: ShipmentProductOption[];
  brands: ShipmentProductOption[];
  rate: number;
  initialIdempotencyKey: string;
}) {
  const [state, setState] = useState<{ ok: boolean; message: string; id?: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const [supplierId, setSupplierId] = useState(String(suppliers[0]?.id ?? ""));
  const formRef = useRef<HTMLFormElement>(null);
  const initialMode = products.length ? "existing" : "new";
  const [lines, setLines] = useState<ReceiptLine[]>([
    emptyLine(initialMode, categories[0] ? String(categories[0].id) : ""),
  ]);
  const [invoiceCurrency, setInvoiceCurrency] = useState<SupplierInvoiceCurrency>("USD");
  const [invoiceExchangeRate, setInvoiceExchangeRate] = useState("");
  const [variantsByProduct, setVariantsByProduct] = useState<Record<string, VariantOption[]>>({});
  const [loadingVariantProducts, setLoadingVariantProducts] = useState<string[]>([]);
  const [variantLoadErrors, setVariantLoadErrors] = useState<Record<string, boolean>>({});
  const [shippingCostUsd, setShippingCostUsd] = useState("0");
  const [customsCostUsd, setCustomsCostUsd] = useState("0");
  const [invoiceAttachments, setInvoiceAttachments] = useState<InvoiceAttachmentDraft[]>([]);
  const [uploadingInvoices, setUploadingInvoices] = useState(false);
  const [invoiceUploadError, setInvoiceUploadError] = useState<string | null>(null);
  const invoiceInputRef = useRef<HTMLInputElement>(null);
  const supplierOptions: SearchableOption[] = suppliers.map(({ id, name, phone }) => ({
    id,
    label: `${name} · ${phone || `#${id}`}`,
  }));
  const productOptions: SearchableOption[] = products.map((product) => ({
    id: product.id,
    label: product.sku ? `${product.name} · ${product.sku}` : `${product.name} · #${product.id}`,
    detail: `متاح ${product.stock} قطعة`,
  }));

  async function loadVariants(productId: string) {
    if (!productId || variantsByProduct[productId] || loadingVariantProducts.includes(productId)) return;
    setLoadingVariantProducts((current) => [...current, productId]);
    setVariantLoadErrors((current) => ({ ...current, [productId]: false }));
    try {
      const result = await getShipmentProductVariants(Number(productId));
      if (!result.ok) {
        setVariantLoadErrors((current) => ({ ...current, [productId]: true }));
        return;
      }
      setVariantsByProduct((current) => ({ ...current, [productId]: result.variants }));
    } catch {
      setVariantLoadErrors((current) => ({ ...current, [productId]: true }));
    } finally {
      setLoadingVariantProducts((current) => current.filter((id) => id !== productId));
    }
  }

  function updateLine(index: number, key: "productId" | "variantId" | "quantity" | "unitCostInvoice", value: string) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [key]: value } : line)));
  }

  function updateNewProduct(index: number, newProduct: ShipmentProductDraft) {
    const match = products.find((product) => product.sku === newProduct.sku.trim());
    if (match) {
      setLines((current) => current.map((line, i) => i === index
        ? { ...line, mode: "existing", productId: String(match.id), variantId: "", newProduct }
        : line));
      void loadVariants(String(match.id));
      return;
    }
    setLines((current) => current.map((line, i) => (i === index ? { ...line, newProduct } : line)));
  }

  function selectProduct(index: number, productId: string) {
    setLines((current) => current.map((line, i) => (i === index
      ? { ...line, productId, variantId: "" }
      : line)));
    if (productId) void loadVariants(productId);
  }

  function setLineMode(index: number, mode: ReceiptLine["mode"]) {
    setLines((current) => current.map((line, i) => i === index
      ? { ...emptyLine(mode, categories[0] ? String(categories[0].id) : ""), quantity: line.quantity, unitCostInvoice: line.unitCostInvoice }
      : line));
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
    productId: line.mode === "existing" && line.productId ? Number(line.productId) : null,
    variantId: line.mode === "existing" && line.variantId ? Number(line.variantId) : null,
    newProduct: line.mode === "new" ? {
      ...line.newProduct,
      categoryId: line.newProduct.categoryId ? Number(line.newProduct.categoryId) : null,
      brandId: line.newProduct.brandId ? Number(line.newProduct.brandId) : null,
      priceUsd: line.newProduct.priceUsd.trim() ? Number(line.newProduct.priceUsd) : null,
      discountPercent: Number(line.newProduct.discountPercent),
      warrantyMonths: Number(line.newProduct.warrantyMonths),
      offerEndsAt: line.newProduct.offerEndsAt
        ? new Date(line.newProduct.offerEndsAt).toISOString()
        : "",
      variants: line.newProduct.variants.map((variant) => ({
        ...variant,
        shipmentQuantity: Number(variant.shipmentQuantity) || 0,
      })),
      specs: line.newProduct.specs.filter((spec) => spec.key.trim() && spec.value.trim()),
      images: line.newProduct.images.map((path) => ({ path })),
    } : null,
    quantity: line.quantity.trim() ? Number(line.quantity) : null,
    unitCostInvoice: line.unitCostInvoice.trim() ? Number(line.unitCostInvoice) : null,
  })));
  const itemsTotalUsd = lines.reduce((total, line) => {
    const quantity = Number(line.quantity) || 0;
    const cost = Number(line.unitCostInvoice) || 0;
    return total + quantity * invoiceUnitToUsd(cost, invoiceCurrency, Number(invoiceExchangeRate));
  }, 0);
  const invoiceTotalOriginal = lines.reduce(
    (total, line) => total + (Number(line.quantity) || 0) * (Number(line.unitCostInvoice) || 0),
    0,
  );
  const totalUsd = itemsTotalUsd + (Number(shippingCostUsd) || 0) + (Number(customsCostUsd) || 0);

  useEffect(() => {
    const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
    if (!(keyInput instanceof HTMLInputElement)) return;
    const storedKey = sessionStorage.getItem("cyber-center:shipment-idempotency-key");
    if (storedKey) {
      keyInput.value = storedKey;
    } else {
      sessionStorage.setItem("cyber-center:shipment-idempotency-key", keyInput.value);
    }
  }, []);

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createIncomingShipment(state, formData);
      setState(result);
      if (!result.ok) return;
      setInvoiceAttachments([]);
      if (invoiceInputRef.current) invoiceInputRef.current.value = "";
      const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
      if (keyInput instanceof HTMLInputElement) {
        const nextKey = crypto.randomUUID();
        keyInput.value = nextKey;
        sessionStorage.setItem("cyber-center:shipment-idempotency-key", nextKey);
      }
    });
  }

  async function uploadInvoiceFiles(files: FileList | null) {
    if (!files?.length) return;
    setInvoiceUploadError(null);
    const selected = Array.from(files);
    if (invoiceAttachments.length + selected.length > MAX_INVOICE_FILES) {
      setInvoiceUploadError(`يمكن إرفاق ${MAX_INVOICE_FILES} ملفات كحد أقصى لكل فاتورة`);
      if (invoiceInputRef.current) invoiceInputRef.current.value = "";
      return;
    }
    const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
    if (!(keyInput instanceof HTMLInputElement) || !keyInput.value) {
      setInvoiceUploadError("تعذر تجهيز رقم الشحنة؛ أعد تحميل الصفحة ثم حاول مجدداً");
      return;
    }

    const supabase = createClient();
    const uploaded: InvoiceAttachmentDraft[] = [];
    setUploadingInvoices(true);
    for (const file of selected) {
      const extension = INVOICE_FILE_TYPES[file.type as keyof typeof INVOICE_FILE_TYPES];
      if (!extension) {
        setInvoiceUploadError(`صيغة ${file.name} غير مدعومة؛ اختر PDF أو JPG أو PNG أو WEBP`);
        break;
      }
      if (file.size <= 0 || file.size > MAX_INVOICE_FILE_BYTES) {
        setInvoiceUploadError(`حجم ${file.name} يجب أن يكون أقل من 15 ميغابايت`);
        break;
      }
      const path = `receipts/${keyInput.value}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("supplier-invoices").upload(path, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false,
      });
      if (error) {
        setInvoiceUploadError(`تعذر رفع ${file.name}: ${error.message}`);
        break;
      }
      uploaded.push({
        path,
        fileName: file.name.slice(0, 240),
        contentType: file.type as InvoiceAttachmentDraft["contentType"],
        fileSize: file.size,
      });
    }
    if (uploaded.length) setInvoiceAttachments((current) => [...current, ...uploaded]);
    setUploadingInvoices(false);
    if (invoiceInputRef.current) invoiceInputRef.current.value = "";
  }

  async function removeInvoiceAttachment(attachment: InvoiceAttachmentDraft) {
    setInvoiceUploadError(null);
    const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
    if (!(keyInput instanceof HTMLInputElement) || !keyInput.value) {
      setInvoiceUploadError("تعذر التحقق من رقم الشحنة؛ أعد تحميل الصفحة.");
      return;
    }
    const result = await removeTemporarySupplierInvoice(attachment.path, keyInput.value);
    if (!result.ok) {
      setInvoiceUploadError(`تعذر حذف الملف ${attachment.fileName}`);
      return;
    }
    setInvoiceAttachments((current) => current.filter((file) => file.path !== attachment.path));
  }

  return (
    <form ref={formRef} onSubmit={submitForm} className="flex flex-col gap-4 p-4">
      <input type="hidden" name="idempotencyKey" defaultValue={initialIdempotencyKey} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="المورد" htmlFor="receipt-supplier">
          <SearchableSelect
            id="receipt-supplier"
            name="supplierId"
            value={supplierId}
            options={supplierOptions}
            onChange={setSupplierId}
            placeholder="ابحث عن المورد"
            required
          />
        </Field>
        <Field label="موعد الوصول المتوقع (اختياري)" htmlFor="receipt-date">
          <Input id="receipt-date" name="expectedArrivalOn" type="date" defaultValue="" dir="ltr" />
        </Field>
        <Field label="رقم فاتورة المورد" htmlFor="receipt-invoice">
          <Input id="receipt-invoice" name="invoiceRef" maxLength={120} />
        </Field>
        <Field label="عملة فاتورة البضائع" htmlFor="receipt-invoice-currency">
          <Select
            id="receipt-invoice-currency"
            name="invoiceCurrency"
            value={invoiceCurrency}
            onChange={(event) => changeInvoiceCurrency(event.target.value as SupplierInvoiceCurrency)}
          >
            <option value="USD">دولار أمريكي</option>
            <option value="CNY">يوان صيني</option>
          </Select>
          <p className="mt-1 text-xs text-muted">عند التحويل من الدولار إلى اليوان أدخل سعر الصرف ثم أعد إدخال تكلفة القطعة.</p>
        </Field>
        {invoiceCurrency === "CNY" ? (
          <Field label="كم يواناً يساوي 1 دولار؟" htmlFor="receipt-invoice-rate">
            <Input
              id="receipt-invoice-rate"
              name="invoiceExchangeRate"
              type="number"
              min="0.000001"
              max="1000000"
              step="0.000001"
              value={invoiceExchangeRate}
              onChange={(event) => setInvoiceExchangeRate(event.target.value)}
              dir="ltr"
              required
            />
          </Field>
        ) : (
          <input type="hidden" name="invoiceExchangeRate" value="1" />
        )}
        <Field label="فاتورة المورد الأصلية" htmlFor="receipt-invoice-files">
          <Input
            ref={invoiceInputRef}
            id="receipt-invoice-files"
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            multiple
            disabled={uploadingInvoices}
            onChange={(event) => uploadInvoiceFiles(event.target.files)}
          />
          <p className="mt-1 text-xs text-muted">PDF أو JPG أو PNG أو WEBP · حتى 10 ملفات · 15 ميغابايت لكل ملف. تحفظ الملفات بشكل خاص ولا يراها إلا المدير.</p>
        </Field>
        <Field label="تكلفة الشحن بالدولار" htmlFor="receipt-shipping">
          <Input
            id="receipt-shipping"
            name="shippingCostUsd"
            type="number"
            min="0"
            max="1000000000000"
            step="0.01"
            value={shippingCostUsd}
            onChange={(event) => setShippingCostUsd(event.target.value)}
            dir="ltr"
            required
          />
        </Field>
        <Field label="الجمارك والتخليص بالدولار" htmlFor="receipt-customs">
          <Input
            id="receipt-customs"
            name="customsCostUsd"
            type="number"
            min="0"
            max="1000000000000"
            step="0.01"
            value={customsCostUsd}
            onChange={(event) => setCustomsCostUsd(event.target.value)}
            dir="ltr"
            required
          />
        </Field>
        <Field label="ملاحظات" htmlFor="receipt-notes">
          <Input id="receipt-notes" name="notes" maxLength={1000} />
        </Field>
      </div>

      {invoiceAttachments.length > 0 && (
        <ul className="flex flex-col gap-2 rounded-xl border border-border p-3">
          {invoiceAttachments.map((attachment) => (
            <li key={attachment.path} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileText size={16} className="shrink-0 text-primary-strong" aria-hidden />
                <span className="truncate">{attachment.fileName}</span>
                <span className="shrink-0 text-xs text-muted">{(attachment.fileSize / 1024 / 1024).toFixed(1)} MB</span>
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => removeInvoiceAttachment(attachment)} disabled={uploadingInvoices}>
                <X size={15} aria-hidden />
                إزالة
              </Button>
            </li>
          ))}
        </ul>
      )}
      {uploadingInvoices && (
        <p className="flex items-center gap-2 text-sm text-muted" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ رفع ملفات الفاتورة...
        </p>
      )}
      {invoiceUploadError && <p className="text-sm text-danger" role="alert">{invoiceUploadError}</p>}

      <div className="rounded-xl border border-border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
          <div>
            <h3 className="text-sm font-semibold">أصناف الشحنة</h3>
            <p className="mt-1 text-xs text-muted">الكميات تُسجل بالقطع فقط. اختر منتجاً موجوداً أو أنشئ منتجاً جديداً من بيانات الشحنة.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={lines.length >= 100}
            onClick={() => setLines((current) => [...current, emptyLine(products.length ? "existing" : "new", categories[0] ? String(categories[0].id) : "")])}
          >
            إضافة صنف
          </Button>
        </div>
        <div className="flex flex-col gap-3 p-3">
          {lines.map((line, index) => {
            const variants = variantsByProduct[line.productId] ?? [];
            const selectedVariant = variants.find((variant) => String(variant.id) === line.variantId);
            return (
            <div key={index} className="flex flex-col gap-3 rounded-lg bg-background p-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr]">
                <Field label="نوع الصنف" htmlFor={`receipt-mode-${index}`}>
                  <Select
                    id={`receipt-mode-${index}`}
                    value={line.mode}
                    onChange={(event) => setLineMode(index, event.target.value as ReceiptLine["mode"])}
                  >
                    <option value="existing" disabled={!products.length}>اختيار منتج موجود</option>
                    <option value="new" disabled={!categories.length}>إنشاء منتج جديد للمتجر</option>
                  </Select>
                </Field>
                {line.mode === "existing" ? (
                  <>
                    <Field label="المنتج" htmlFor={`receipt-product-${index}`}>
                        <SearchableSelect
                          id={`receipt-product-${index}`}
                          name={`product-${index}`}
                          value={line.productId}
                          options={productOptions}
                          onChange={(value) => selectProduct(index, value)}
                          placeholder="ابحث بالاسم أو SKU"
                          required
                        />
                    </Field>
                    {loadingVariantProducts.includes(line.productId) && (
                      <p className="text-xs text-muted sm:col-span-2">جارِ تحميل ألوان المنتج…</p>
                    )}
                    {variantLoadErrors[line.productId] && (
                      <p className="text-xs text-danger sm:col-span-2" role="alert">تعذر تحميل ألوان المنتج؛ أعد اختيار المنتج للمحاولة مجدداً.</p>
                    )}
                    {variants.length > 0 && (
                      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <Field label="لون الصنف المستلم" htmlFor={`receipt-variant-${index}`}>
                          <Select
                            id={`receipt-variant-${index}`}
                            value={line.variantId}
                            onChange={(event) => updateLine(index, "variantId", event.target.value)}
                          >
                            <option value="">المخزون العام</option>
                            {variants.map((variant) => (
                              <option key={variant.id} value={variant.id}>
                                {variant.colorName} · متاح {variant.stock} قطعة
                              </option>
                            ))}
                          </Select>
                        </Field>
                        {selectedVariant && (
                          <div className="flex items-center gap-3 rounded-xl border border-border p-2">
                            {imageUrl(selectedVariant.imagePath) && (
                              <Image
                                src={imageUrl(selectedVariant.imagePath)!}
                                alt={`لون ${selectedVariant.colorName}`}
                                width={52}
                                height={52}
                                className="h-13 w-13 rounded-lg object-cover"
                              />
                            )}
                            <span
                              className="h-5 w-5 shrink-0 rounded-full border border-border"
                              style={{ backgroundColor: selectedVariant.colorHex }}
                              aria-label={`اللون ${selectedVariant.colorName}`}
                            />
                            <div className="text-xs">
                              <p className="font-semibold">{selectedVariant.colorName}</p>
                              <p className="mt-1 text-muted">المتاح حالياً: {selectedVariant.stock} قطعة</p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-muted sm:col-span-2">
                      اختر لوناً لتحديث مخزونه، أو اتركه للمخزون العام. تُحدّث التكلفة ويبقى سعر البيع كما هو.
                    </p>
                  </>
                ) : (
                  <p className="self-center text-sm text-muted">
                    أضف بيانات المنتج كما تظهر في نموذج المنتجات.
                  </p>
                )}
              </div>

              {line.mode === "new" && (
                <ShipmentProductFields
                  prefix={`shipment-product-${index}`}
                  value={line.newProduct}
                  onChange={(newProduct) => updateNewProduct(index, newProduct)}
                  categories={categories}
                  brands={brands}
                  quantity={line.quantity}
                  rate={rate}
                />
              )}

              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Field label="عدد القطع" htmlFor={`receipt-quantity-${index}`}>
                  <Input
                    id={`receipt-quantity-${index}`}
                    type="number"
                    min="1"
                    max="1000000"
                    step="1"
                    value={line.quantity}
                    onChange={(event) => updateLine(index, "quantity", event.target.value)}
                    required
                    dir="ltr"
                  />
                </Field>
                <Field
                  label={`تكلفة القطعة بال${invoiceCurrency === "CNY" ? "يوان" : "دولار"}`}
                  htmlFor={`receipt-cost-${index}`}
                >
                  <Input
                    id={`receipt-cost-${index}`}
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={line.unitCostInvoice}
                    onChange={(event) => updateLine(index, "unitCostInvoice", event.target.value)}
                    required
                    dir="ltr"
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={lines.length === 1}
                  aria-label={`حذف الصنف ${index + 1}`}
                  onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                  className="self-end"
                >
                  حذف
                </Button>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl bg-surface-2 p-4 text-sm">
        <p>إجمالي فاتورة البضائع: <bdi dir="ltr" className="num font-semibold">{formatSupplierInvoiceAmount(invoiceTotalOriginal, invoiceCurrency)}</bdi></p>
        {invoiceCurrency === "CNY" && (
          <p className="mt-1 text-xs text-muted">
            سعر التحويل: 1 دولار = {Number(invoiceExchangeRate || 0).toLocaleString("ar-LY")} يوان · قيمة البضائع المسجلة {formatUsd(itemsTotalUsd)}
          </p>
        )}
        <p className="mt-1 font-semibold">إجمالي الشحنة بالدولار: <span className="num">{formatUsd(totalUsd)}</span></p>
        <p className="mt-1 text-xs text-muted">
          يحوّل النظام تكلفة كل قطعة إلى أقرب سنت. الشحن والجمارك بالدولار، ودفعات المورد تبقى بالدولار أو الدينار. هذه فاتورة قادمة؛ لن يتغير المخزون حتى تأكيد الوصول. تقديرها {formatPrice(totalUsd * rate)} د.ل.
        </p>
      </div>

      <input type="hidden" name="itemsJson" value={itemsJson} />
      <input type="hidden" name="invoiceAttachmentsJson" value={JSON.stringify(invoiceAttachments)} readOnly />
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" disabled={pending || uploadingInvoices || !suppliers.length || (!products.length && !categories.length)} className="self-start">
        {pending ? "جارِ تسجيل الفاتورة…" : uploadingInvoices ? "جارِ رفع الملفات…" : "تسجيل فاتورة البضاعة القادمة"}
      </Button>
      {!suppliers.length && <p className="text-sm text-warning">أضف مورداً أولاً لتسجيل الشحنات.</p>}
      {!categories.length && <p className="text-sm text-warning">لا توجد فئات نشطة؛ أضف فئة قبل إنشاء منتجات جديدة.</p>}
    </form>
  );
}
