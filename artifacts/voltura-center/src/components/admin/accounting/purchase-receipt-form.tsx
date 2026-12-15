"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { getShipmentProductVariants, receiveInventoryShipment } from "@/app/actions/admin";
import { formatUsd } from "@/lib/currency";
import { imageUrl } from "@/lib/images";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

type SupplierOption = { id: number; name: string };
type ProductOption = { id: number; name: string; sku: string | null; stock: number };
type VariantOption = { id: number; colorName: string; colorHex: string; imagePath: string; stock: number; sku: string | null };
type CategoryOption = { id: number; name: string; parentId: number | null };
type ReceiptLine = {
  mode: "existing" | "new";
  productId: string;
  variantId: string;
  name: string;
  categoryId: string;
  priceUsd: string;
  sku: string;
  quantity: string;
  unitCostUsd: string;
};

const emptyLine = (mode: ReceiptLine["mode"], categoryId = ""): ReceiptLine => ({
  mode,
  productId: "",
  variantId: "",
  name: "",
  categoryId,
  priceUsd: "",
  sku: "",
  quantity: "1",
  unitCostUsd: "",
});

export function PurchaseReceiptForm({
  suppliers,
  products,
  categories,
  today,
  rate,
  initialIdempotencyKey,
}: {
  suppliers: SupplierOption[];
  products: ProductOption[];
  categories: CategoryOption[];
  today: string;
  rate: number;
  initialIdempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(receiveInventoryShipment, null);
  const formRef = useRef<HTMLFormElement>(null);
  const initialMode = products.length ? "existing" : "new";
  const [lines, setLines] = useState<ReceiptLine[]>([
    emptyLine(initialMode, categories[0] ? String(categories[0].id) : ""),
  ]);
  const [variantsByProduct, setVariantsByProduct] = useState<Record<string, VariantOption[]>>({});
  const [loadingVariantProducts, setLoadingVariantProducts] = useState<string[]>([]);
  const [variantLoadErrors, setVariantLoadErrors] = useState<Record<string, boolean>>({});
  const [shippingCostUsd, setShippingCostUsd] = useState("0");
  const [customsCostUsd, setCustomsCostUsd] = useState("0");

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

  function updateLine(index: number, key: keyof ReceiptLine, value: string) {
    if (key === "sku") {
      const match = products.find((product) => product.sku === value.trim());
      if (match) {
        setLines((current) => current.map((line, i) => i === index
          ? { ...line, mode: "existing", productId: String(match.id), variantId: "", sku: value }
          : line));
        void loadVariants(String(match.id));
        return;
      }
    }
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [key]: value } : line)));
  }

  function selectProduct(index: number, productId: string) {
    setLines((current) => current.map((line, i) => (i === index
      ? { ...line, productId, variantId: "" }
      : line)));
    if (productId) void loadVariants(productId);
  }

  function setLineMode(index: number, mode: ReceiptLine["mode"]) {
    setLines((current) => current.map((line, i) => i === index
      ? { ...emptyLine(mode, categories[0] ? String(categories[0].id) : ""), quantity: line.quantity, unitCostUsd: line.unitCostUsd }
      : line));
  }

  const itemsJson = JSON.stringify(lines.map((line) => ({
    productId: line.mode === "existing" && line.productId ? Number(line.productId) : null,
    variantId: line.mode === "existing" && line.variantId ? Number(line.variantId) : null,
    newProduct: line.mode === "new" ? {
      name: line.name.trim(),
      categoryId: line.categoryId ? Number(line.categoryId) : null,
      priceUsd: line.priceUsd.trim() ? Number(line.priceUsd) : null,
      sku: line.sku.trim(),
    } : null,
    quantity: line.quantity.trim() ? Number(line.quantity) : null,
    unitCostUsd: line.unitCostUsd.trim() ? Number(line.unitCostUsd) : null,
  })));
  const itemsTotalUsd = lines.reduce((total, line) => {
    const quantity = Number(line.quantity) || 0;
    const cost = Number(line.unitCostUsd) || 0;
    return total + quantity * cost;
  }, 0);
  const totalUsd = itemsTotalUsd + (Number(shippingCostUsd) || 0) + (Number(customsCostUsd) || 0);

  useEffect(() => {
    const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
    if (!(keyInput instanceof HTMLInputElement)) return;
    const storedKey = sessionStorage.getItem("voltura:shipment-idempotency-key");
    if (storedKey) {
      keyInput.value = storedKey;
    } else {
      sessionStorage.setItem("voltura:shipment-idempotency-key", keyInput.value);
    }
  }, []);

  useEffect(() => {
    if (!state?.ok) return;
    const keyInput = formRef.current?.elements.namedItem("idempotencyKey");
    if (!(keyInput instanceof HTMLInputElement)) return;
    const nextKey = crypto.randomUUID();
    keyInput.value = nextKey;
    sessionStorage.setItem("voltura:shipment-idempotency-key", nextKey);
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4 p-4">
      <input type="hidden" name="idempotencyKey" defaultValue={initialIdempotencyKey} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="المورد" htmlFor="receipt-supplier">
          <Select id="receipt-supplier" name="supplierId" required defaultValue={suppliers[0]?.id ?? ""}>
            <option value="">اختر المورد</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </Select>
        </Field>
        <Field label="تاريخ الاستلام" htmlFor="receipt-date">
          <Input id="receipt-date" name="receivedOn" type="date" required defaultValue={today} dir="ltr" />
        </Field>
        <Field label="رقم فاتورة المورد" htmlFor="receipt-invoice">
          <Input id="receipt-invoice" name="invoiceRef" maxLength={120} />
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
                      <Select
                        id={`receipt-product-${index}`}
                        value={line.productId}
                        onChange={(event) => selectProduct(index, event.target.value)}
                        required
                      >
                        <option value="">اختر المنتج</option>
                        {products.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name}{product.sku ? ` · ${product.sku}` : ""} · متاح ${product.stock} قطعة
                          </option>
                        ))}
                      </Select>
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
                            <option value="">المخزون العام بدون لون</option>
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
                  <Field label="اسم المنتج الجديد" htmlFor={`receipt-product-name-${index}`}>
                    <Input
                      id={`receipt-product-name-${index}`}
                      value={line.name}
                      onChange={(event) => updateLine(index, "name", event.target.value)}
                      minLength={3}
                      maxLength={200}
                      required
                    />
                  </Field>
                )}
              </div>

              {line.mode === "new" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="فئة المنتج" htmlFor={`receipt-category-${index}`}>
                    <Select
                      id={`receipt-category-${index}`}
                      value={line.categoryId}
                      onChange={(event) => updateLine(index, "categoryId", event.target.value)}
                      required
                    >
                      <option value="">اختر الفئة</option>
                      {categories.map((category) => {
                        const parent = categories.find((candidate) => candidate.id === category.parentId);
                        return <option key={category.id} value={category.id}>{parent ? `${parent.name} / ` : ""}{category.name}</option>;
                      })}
                    </Select>
                  </Field>
                  <Field label="سعر البيع بالدولار" htmlFor={`receipt-product-price-${index}`}>
                    <Input
                      id={`receipt-product-price-${index}`}
                      type="number"
                      min="0.01"
                      max="1000000"
                      step="0.01"
                      value={line.priceUsd}
                      onChange={(event) => updateLine(index, "priceUsd", event.target.value)}
                      dir="ltr"
                      required
                    />
                  </Field>
                  <Field label="رمز المنتج SKU اختياري" htmlFor={`receipt-product-sku-${index}`}>
                    <Input
                      id={`receipt-product-sku-${index}`}
                      value={line.sku}
                      onChange={(event) => updateLine(index, "sku", event.target.value)}
                      maxLength={60}
                      dir="ltr"
                    />
                  </Field>
                  <p className="text-xs text-muted sm:col-span-3">
                    عند تطابق SKU مع منتج نشط، تُضاف القطع إليه وتُحدّث تكلفته؛ سعر البيع لا يتغير.
                  </p>
                </div>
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
                <Field label="تكلفة القطعة بالدولار" htmlFor={`receipt-cost-${index}`}>
                  <Input
                    id={`receipt-cost-${index}`}
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={line.unitCostUsd}
                    onChange={(event) => updateLine(index, "unitCostUsd", event.target.value)}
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
        <p className="font-semibold">إجمالي الشحنة: <span className="num">{formatUsd(totalUsd)}</span></p>
        <p className="mt-1 text-xs text-muted">
          يعادل تقريباً {(totalUsd * rate).toLocaleString("ar-LY")} د.ل بسعر الصرف الحالي (1$ = {rate} د.ل). يحفظ النظام سعر الصرف عند الاستلام.
        </p>
      </div>

      <input type="hidden" name="itemsJson" value={itemsJson} />
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" disabled={pending || !suppliers.length || (!products.length && !categories.length)} className="self-start">
        {pending ? "جارِ تسجيل الشحنة…" : "تسجيل الشحنة بالدولار وتحديث المخزون"}
      </Button>
      {!suppliers.length && <p className="text-sm text-warning">أضف مورداً أولاً لتسجيل الشحنات.</p>}
      {!categories.length && <p className="text-sm text-warning">لا توجد فئات نشطة؛ أضف فئة قبل إنشاء منتجات جديدة.</p>}
    </form>
  );
}
