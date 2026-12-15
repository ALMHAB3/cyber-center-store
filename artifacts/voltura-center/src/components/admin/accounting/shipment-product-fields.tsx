"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { discountedPrice, formatPrice } from "@/lib/format";
import { formatUsd, lydFromUsd } from "@/lib/currency";
import { ImageUploader } from "@/components/admin/image-uploader";
import { Panel } from "@/components/admin/ui";

export type ShipmentProductVariantDraft = {
  colorName: string;
  colorHex: string;
  sku: string;
  imagePath: string;
  shipmentQuantity: string;
};

export type ShipmentProductDraft = {
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  brandId: string;
  description: string;
  priceUsd: string;
  discountPercent: string;
  warrantyMonths: string;
  offerEndsAt: string;
  isFeatured: boolean;
  isActive: boolean;
  specs: { key: string; value: string }[];
  images: string[];
  variants: ShipmentProductVariantDraft[];
};

export type ShipmentProductOption = { id: number; name: string; parentId?: number | null };

export function emptyShipmentProductDraft(categoryId = ""): ShipmentProductDraft {
  return {
    name: "",
    slug: "",
    sku: "",
    categoryId,
    brandId: "",
    description: "",
    priceUsd: "",
    discountPercent: "0",
    warrantyMonths: "0",
    offerEndsAt: "",
    isFeatured: false,
    isActive: true,
    specs: [],
    images: [],
    variants: [],
  };
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\x00-\x7F]/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function ShipmentProductFields({
  prefix,
  value,
  onChange,
  categories,
  brands,
  quantity,
  rate,
}: {
  prefix: string;
  value: ShipmentProductDraft;
  onChange: (next: ShipmentProductDraft) => void;
  categories: ShipmentProductOption[];
  brands: ShipmentProductOption[];
  quantity: string;
  rate: number;
}) {
  const update = <K extends keyof ShipmentProductDraft>(key: K, next: ShipmentProductDraft[K]) => {
    onChange({ ...value, [key]: next });
  };
  const totalQuantity = Number(quantity) || 0;
  const allocatedQuantity = value.variants.reduce((sum, variant) => sum + (Number(variant.shipmentQuantity) || 0), 0);
  const unassignedQuantity = Math.max(0, totalQuantity - allocatedQuantity);
  const priceUsd = Number(value.priceUsd) || 0;
  const discountPercent = Number(value.discountPercent) || 0;
  const priceLyd = priceUsd > 0 ? lydFromUsd(priceUsd, rate) : 0;
  const salePriceLyd = discountedPrice(priceLyd, discountPercent);
  const roots = categories.filter((category) => !category.parentId);

  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      <Panel title="بيانات المنتج الجديد">
        <div className="grid gap-3 p-3 sm:grid-cols-2">
          <Field label="اسم المنتج" htmlFor={`${prefix}-name`} className="sm:col-span-2">
            <Input
              id={`${prefix}-name`}
              value={value.name}
              onChange={(event) => update("name", event.target.value)}
              onBlur={() => {
                if (!value.slug) update("slug", slugify(value.name));
              }}
              minLength={3}
              maxLength={200}
              required
            />
          </Field>
          <Field label="الرابط (slug)" htmlFor={`${prefix}-slug`} hint="يظهر في عنوان صفحة المنتج">
            <Input
              id={`${prefix}-slug`}
              value={value.slug}
              onChange={(event) => update("slug", event.target.value)}
              maxLength={120}
              dir="ltr"
              required
            />
          </Field>
          <Field label="رمز المنتج SKU" htmlFor={`${prefix}-sku`} hint="إذا طابق منتجاً نشطاً، سيستخدمه النظام دون تغيير بياناته">
            <Input
              id={`${prefix}-sku`}
              value={value.sku}
              onChange={(event) => update("sku", event.target.value)}
              maxLength={60}
              dir="ltr"
            />
          </Field>
          <Field label="القسم" htmlFor={`${prefix}-category`}>
            <Select
              id={`${prefix}-category`}
              value={value.categoryId}
              onChange={(event) => update("categoryId", event.target.value)}
              required
            >
              <option value="">اختر القسم</option>
              {roots.map((root) => (
                <optgroup key={root.id} label={root.name}>
                  <option value={root.id}>{root.name}</option>
                  {categories.filter((category) => category.parentId === root.id).map((category) => (
                    <option key={category.id} value={category.id}>— {category.name}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="الماركة" htmlFor={`${prefix}-brand`}>
            <Select id={`${prefix}-brand`} value={value.brandId} onChange={(event) => update("brandId", event.target.value)}>
              <option value="">بدون ماركة</option>
              {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
            </Select>
          </Field>
          <Field label="الوصف" htmlFor={`${prefix}-description`} className="sm:col-span-2">
            <Textarea
              id={`${prefix}-description`}
              rows={4}
              value={value.description}
              onChange={(event) => update("description", event.target.value)}
              maxLength={5000}
            />
          </Field>
        </div>
      </Panel>

      <Panel title="صور المنتج">
        <div className="p-3">
          <ImageUploader folder="products" value={value.images} onChange={(images) => update("images", images)} />
        </div>
      </Panel>

      <Panel
        title="ألوان المنتج"
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={value.variants.length >= 24}
            onClick={() => update("variants", [
              ...value.variants,
              { colorName: "", colorHex: "#000000", sku: "", imagePath: "", shipmentQuantity: "0" },
            ])}
          >
            <Plus size={14} aria-hidden /> إضافة لون
          </Button>
        }
      >
        <div className="flex flex-col gap-3 p-3">
          <p className="text-xs leading-5 text-muted">
            أضف صور الألوان ووزّع كمية الشحنة عليها. أي قطع غير موزعة ستدخل المخزون العام بدون لون.
          </p>
          {value.variants.map((variant, index) => (
            <section key={`${prefix}-variant-${index}`} className="flex flex-col gap-3 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">اللون {index + 1}</h4>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`حذف اللون ${index + 1}`}
                  onClick={() => update("variants", value.variants.filter((_, variantIndex) => variantIndex !== index))}
                >
                  <X size={16} aria-hidden />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="اسم اللون" htmlFor={`${prefix}-color-name-${index}`}>
                  <Input
                    id={`${prefix}-color-name-${index}`}
                    value={variant.colorName}
                    onChange={(event) => update("variants", value.variants.map((current, variantIndex) => variantIndex === index ? { ...current, colorName: event.target.value } : current))}
                    maxLength={60}
                    required
                  />
                </Field>
                <Field label="رمز اللون" htmlFor={`${prefix}-color-hex-${index}`}>
                  <Input
                    id={`${prefix}-color-hex-${index}`}
                    type="color"
                    className="h-10 p-1"
                    value={variant.colorHex}
                    onChange={(event) => update("variants", value.variants.map((current, variantIndex) => variantIndex === index ? { ...current, colorHex: event.target.value } : current))}
                  />
                </Field>
                <Field label="SKU اللون (اختياري)" htmlFor={`${prefix}-color-sku-${index}`}>
                  <Input
                    id={`${prefix}-color-sku-${index}`}
                    value={variant.sku}
                    onChange={(event) => update("variants", value.variants.map((current, variantIndex) => variantIndex === index ? { ...current, sku: event.target.value } : current))}
                    maxLength={60}
                    dir="ltr"
                  />
                </Field>
                <Field label="قطع هذا اللون من الشحنة" htmlFor={`${prefix}-color-quantity-${index}`}>
                  <Input
                    id={`${prefix}-color-quantity-${index}`}
                    type="number"
                    min="0"
                    max={totalQuantity}
                    step="1"
                    value={variant.shipmentQuantity}
                    onChange={(event) => update("variants", value.variants.map((current, variantIndex) => variantIndex === index ? { ...current, shipmentQuantity: event.target.value } : current))}
                    dir="ltr"
                  />
                </Field>
              </div>
              <Field label="صورة هذا اللون">
                <ImageUploader
                  folder="products"
                  multiple={false}
                  value={variant.imagePath ? [variant.imagePath] : []}
                  onChange={(paths) => update("variants", value.variants.map((current, variantIndex) => variantIndex === index ? { ...current, imagePath: paths[0] ?? "" } : current))}
                />
              </Field>
            </section>
          ))}
          <p className={`rounded-xl bg-surface-2 p-3 text-sm font-semibold ${allocatedQuantity > totalQuantity ? "text-danger" : ""}`}>
            القطع في المخزون العام بعد التوزيع: {unassignedQuantity} · الموزع على الألوان: {allocatedQuantity} من {totalQuantity}
          </p>
        </div>
      </Panel>

      <Panel title="المواصفات">
        <div className="flex flex-col gap-2 p-3">
          {value.specs.map((spec, index) => (
            <div key={`${prefix}-spec-${index}`} className="flex gap-2">
              <label className="sr-only" htmlFor={`${prefix}-spec-key-${index}`}>الخاصية</label>
              <Input
                id={`${prefix}-spec-key-${index}`}
                placeholder="الخاصية"
                value={spec.key}
                onChange={(event) => update("specs", value.specs.map((current, specIndex) => specIndex === index ? { ...current, key: event.target.value } : current))}
                maxLength={60}
              />
              <label className="sr-only" htmlFor={`${prefix}-spec-value-${index}`}>القيمة</label>
              <Input
                id={`${prefix}-spec-value-${index}`}
                placeholder="القيمة"
                value={spec.value}
                onChange={(event) => update("specs", value.specs.map((current, specIndex) => specIndex === index ? { ...current, value: event.target.value } : current))}
                maxLength={200}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`حذف المواصفة ${index + 1}`}
                onClick={() => update("specs", value.specs.filter((_, specIndex) => specIndex !== index))}
              >
                <X size={16} aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="self-start"
            disabled={value.specs.length >= 40}
            onClick={() => update("specs", [...value.specs, { key: "", value: "" }])}
          >
            <Plus size={14} aria-hidden /> إضافة مواصفة
          </Button>
        </div>
      </Panel>

      <Panel title="السعر والظهور">
        <div className="grid gap-3 p-3 sm:grid-cols-2">
          <Field label="السعر بالدولار ($)" htmlFor={`${prefix}-price`} hint={`سعر الصرف الحالي: 1$ = ${rate} د.ل`}>
            <Input
              id={`${prefix}-price`}
              type="number"
              min="0.01"
              max="1000000"
              step="0.01"
              value={value.priceUsd}
              onChange={(event) => update("priceUsd", event.target.value)}
              dir="ltr"
              required
            />
          </Field>
          <Field label="نسبة الخصم %" htmlFor={`${prefix}-discount`}>
            <Input
              id={`${prefix}-discount`}
              type="number"
              min="0"
              max="90"
              step="1"
              value={value.discountPercent}
              onChange={(event) => update("discountPercent", event.target.value)}
              dir="ltr"
              required
            />
          </Field>
          <p className="rounded-xl bg-surface-2 p-3 text-sm sm:col-span-2">
            سعر البيع بعد الخصم: <span className="font-semibold">{formatPrice(salePriceLyd)}</span>
            {priceUsd > 0 && <span className="ms-2 text-xs text-muted">({formatUsd(priceUsd)})</span>}
          </p>
          <Field label="الضمان (شهر)" htmlFor={`${prefix}-warranty`}>
            <Input
              id={`${prefix}-warranty`}
              type="number"
              min="0"
              max="120"
              step="1"
              value={value.warrantyMonths}
              onChange={(event) => update("warrantyMonths", event.target.value)}
              dir="ltr"
            />
          </Field>
          <Field label="ينتهي العرض في (اختياري)" htmlFor={`${prefix}-offer-ends`}>
            <Input
              id={`${prefix}-offer-ends`}
              type="datetime-local"
              value={value.offerEndsAt}
              onChange={(event) => update("offerEndsAt", event.target.value)}
              dir="ltr"
            />
          </Field>
          <div className="flex flex-col gap-3 text-sm sm:col-span-2">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary-strong)]"
                checked={value.isActive}
                onChange={(event) => update("isActive", event.target.checked)}
              />
              ظاهر في المتجر
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary-strong)]"
                checked={value.isFeatured}
                onChange={(event) => update("isFeatured", event.target.checked)}
              />
              منتج مميز (يظهر في الرئيسية)
            </label>
          </div>
          <p className="text-xs leading-5 text-muted sm:col-span-2">
            تكلفة المنتج تُحسب من تكلفة القطعة والشحن والجمارك في هذه الفاتورة؛ لا حاجة لإدخال تكلفة ثانية.
          </p>
        </div>
      </Panel>
    </div>
  );
}
