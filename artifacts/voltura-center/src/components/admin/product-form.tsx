"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { productSchema, type ProductFormValues } from "@/lib/admin-schemas";
import { saveProduct } from "@/app/actions/admin";
import { discountedPrice, formatPrice } from "@/lib/format";
import { formatUsd, lydFromUsd, usdAfterDiscount } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { toast } from "@/components/ui/toaster";
import { ImageUploader } from "./image-uploader";
import { Panel } from "./ui";

type Option = { id: number; name: string; parent_id?: number | null };

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\x00-\x7F]/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function ProductForm({
  id,
  defaults,
  categories,
  brands,
  rate,
  isOwner,
  canEdit,
}: {
  rate: number;
  id: number | null;
  isOwner: boolean;
  canEdit: boolean;
  defaults: ProductFormValues;
  categories: Option[];
  brands: Option[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ProductFormValues>({ resolver: zodResolver(productSchema), defaultValues: defaults });
  const { register, control, handleSubmit, formState, setValue, getValues } = form;
  const specs = useFieldArray({ control, name: "specs" });
  const variants = useFieldArray({ control, name: "variants" });
  const quantityOfferRows = useFieldArray({ control, name: "quantityOffers" });
  const watchedVariants = useWatch({ control, name: "variants" }) ?? [];
  const watchedQuantityOffers = useWatch({ control, name: "quantityOffers" }) ?? [];
  const unassignedStock = Number(useWatch({ control, name: "stock" })) || 0;
  const totalStock = unassignedStock + watchedVariants.reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0);
  const priceUsd = Number(useWatch({ control, name: "priceUsd" })) || 0;
  const percent = Number(useWatch({ control, name: "discountPercent" })) || 0;
  const costUsd = Number(useWatch({ control, name: "costUsd" })) || 0;
  const exact = priceUsd * rate;
  const price = priceUsd > 0 ? lydFromUsd(priceUsd, rate) : 0;
  const sale = discountedPrice(price, percent);
  const profitUsd = usdAfterDiscount(priceUsd, percent) - costUsd;
  const e = formState.errors;

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      setError(null);
      // datetime-local is in the admin's local time; send an absolute timestamp.
      const r = await saveProduct(id, { ...values, offerEndsAt: values.offerEndsAt ? new Date(values.offerEndsAt).toISOString() : "" });
      if (!r.ok) return setError(r.message);
      toast(r.message);
      router.replace("/admin/products");
    }),
  );

  const roots = categories.filter((c) => !c.parent_id);

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
      <fieldset disabled={!canEdit} className="contents">
      {!canEdit && (
        <p className="rounded-xl border border-border bg-surface-2 p-3 text-sm text-muted xl:col-span-2">
          تملك صلاحية مشاهدة المنتج فقط، ولا يمكنك تعديل بياناته.
        </p>
      )}
      <div className="flex flex-col gap-6">
        <Panel title="بيانات المنتج">
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <Field label="اسم المنتج" htmlFor="name" error={e.name?.message} className="sm:col-span-2">
              <Input
                id="name"
                {...register("name", {
                  onBlur: (ev) => {
                    if (!getValues("slug")) setValue("slug", slugify(ev.target.value));
                  },
                })}
              />
            </Field>
            <Field label="الرابط (slug)" htmlFor="slug" error={e.slug?.message} hint="يظهر في عنوان الصفحة: /product/الرابط">
              <Input id="slug" dir="ltr" className="text-end" {...register("slug")} />
            </Field>
            <Field label="رمز المنتج SKU" htmlFor="sku" error={e.sku?.message}>
              <Input id="sku" dir="ltr" className="text-end" {...register("sku")} />
            </Field>
            <Field label="القسم" htmlFor="categoryId" error={e.categoryId?.message}>
              <Select id="categoryId" {...register("categoryId")}>
                <option value="">اختر القسم</option>
                {roots.map((root) => (
                  <optgroup key={root.id} label={root.name}>
                    <option value={root.id}>{root.name}</option>
                    {categories
                      .filter((c) => c.parent_id === root.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          — {c.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="الماركة" htmlFor="brandId">
              <Select id="brandId" {...register("brandId")}>
                <option value="">بدون</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="الوصف" htmlFor="description" className="sm:col-span-2">
              <Textarea id="description" rows={5} {...register("description")} />
            </Field>
          </div>
        </Panel>

        <Panel title="الصور">
          <div className="p-4">
            <Controller
              control={control}
              name="images"
              render={({ field }) => (
                <ImageUploader folder="products" value={field.value.map((i) => i.path)} onChange={(paths) => field.onChange(paths.map((path) => ({ path })))} />
              )}
            />
          </div>
        </Panel>

        <Panel
          title="ألوان المنتج"
          actions={
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={variants.fields.length >= 24}
              onClick={() => variants.append({ variantId: null, colorName: "", colorHex: "#000000", sku: "", imagePath: "", stock: 0 })}
            >
              <Plus size={14} aria-hidden /> إضافة لون
            </Button>
          }
        >
          <div className="flex flex-col gap-4 p-4">
            <p className="text-sm text-muted">
              أضف صورة ومخزوناً لكل لون. عند اختيار اللون في المتجر ستظهر صورته، ويُخصم الطلب من مخزون ذلك اللون.
              المخزون الحالي والشحنات الجديدة محفوظة في المخزون العام؛ وزّعها هنا على الألوان عند معرفة كمياتها.
            </p>
            {variants.fields.length === 0 && (
              <p className="rounded-xl bg-surface-2 p-3 text-sm">
                لا توجد ألوان محددة. أضف لوناً إذا كان المنتج متوفراً بأكثر من لون.
              </p>
            )}
            {variants.fields.map((variant, i) => (
              <section key={variant.id} className="flex flex-col gap-4 rounded-2xl border border-border p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">اللون {i + 1}</h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`حذف اللون ${i + 1}`}
                    title={(Number(watchedVariants[i]?.stock) || 0) > 0 ? "انقل المخزون أولاً" : undefined}
                    disabled={(Number(watchedVariants[i]?.stock) || 0) > 0}
                    onClick={() => variants.remove(i)}
                  >
                    <X size={16} aria-hidden />
                  </Button>
                </div>
                <input type="hidden" {...register(`variants.${i}.variantId`)} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="اسم اللون" htmlFor={`variant-name-${i}`} error={e.variants?.[i]?.colorName?.message}>
                    <Input id={`variant-name-${i}`} placeholder="مثال: أسود" {...register(`variants.${i}.colorName`)} />
                  </Field>
                  <Field label="رمز اللون" htmlFor={`variant-color-${i}`} error={e.variants?.[i]?.colorHex?.message}>
                    <Input id={`variant-color-${i}`} type="color" className="h-10 p-1" {...register(`variants.${i}.colorHex`)} />
                  </Field>
                  <Field label="SKU اللون (اختياري)" htmlFor={`variant-sku-${i}`} error={e.variants?.[i]?.sku?.message}>
                    <Input id={`variant-sku-${i}`} dir="ltr" className="text-end" {...register(`variants.${i}.sku`)} />
                  </Field>
                  <Field label="المخزون" htmlFor={`variant-stock-${i}`} error={e.variants?.[i]?.stock?.message}>
                    <Input id={`variant-stock-${i}`} inputMode="numeric" {...register(`variants.${i}.stock`)} />
                  </Field>
                </div>
                <Field label="صورة هذا اللون" error={e.variants?.[i]?.imagePath?.message}>
                  <Controller
                    control={control}
                    name={`variants.${i}.imagePath`}
                    render={({ field }) => (
                      <ImageUploader
                        folder="products"
                        multiple={false}
                        value={field.value ? [field.value] : []}
                        onChange={(paths) => field.onChange(paths[0] ?? "")}
                      />
                    )}
                  />
                </Field>
              </section>
            ))}
            {e.variants?.message && <FormMessage>{e.variants.message}</FormMessage>}
            <p className="num rounded-xl bg-surface-2 p-3 text-sm font-semibold">
              إجمالي المخزون: {totalStock} قطعة
            </p>
          </div>
        </Panel>

        <Panel title="المواصفات" actions={<Button size="sm" variant="outline" onClick={() => specs.append({ key: "", value: "" })}><Plus size={14} aria-hidden /> إضافة</Button>}>
          <div className="flex flex-col gap-2 p-4">
            {specs.fields.length === 0 && <p className="text-sm text-muted">مثال: المعالج = Core i5، الرام = 16GB. المواصفات تظهر كفلاتر في صفحة القسم.</p>}
            {specs.fields.map((f, i) => (
              <div key={f.id} className="flex gap-2">
                <label className="sr-only" htmlFor={`spec-k-${i}`}>الخاصية</label>
                <Input id={`spec-k-${i}`} placeholder="الخاصية" {...register(`specs.${i}.key`)} />
                <label className="sr-only" htmlFor={`spec-v-${i}`}>القيمة</label>
                <Input id={`spec-v-${i}`} placeholder="القيمة" {...register(`specs.${i}.value`)} />
                <Button variant="ghost" size="icon" onClick={() => specs.remove(i)} aria-label="حذف">
                  <X size={16} aria-hidden />
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="flex flex-col gap-6 xl:sticky xl:top-6">
        <Panel title="السعر والمخزون">
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-1">
            <Field label="السعر بالدولار ($)" htmlFor="priceUsd" error={e.priceUsd?.message} hint={`أدخل السعر بالسنتات؛ يُرفع سعر العميل للأعلى إلى دولار صحيح · الصرف 1$ = ${rate} د.ل`}>
              <Input id="priceUsd" inputMode="decimal" dir="ltr" className="num text-end" {...register("priceUsd")} />
            </Field>
            <Field label="نسبة الخصم %" htmlFor="discountPercent" error={e.discountPercent?.message}>
              <Input id="discountPercent" inputMode="numeric" className="num" {...register("discountPercent")} />
            </Field>
            <div className="rounded-xl bg-surface-2 p-3 text-sm sm:col-span-2 xl:col-span-1">
              <p className="text-muted">السعر بالدينار (تقريب لأعلى إلى أقرب 5):</p>
              <p className="num mt-1 text-xl font-bold">{formatPrice(sale)}</p>
              {priceUsd > 0 && (
                <p className="num mt-1 text-xs text-muted">
                  {formatUsd(priceUsd)} × {rate} = {Number(exact.toFixed(2))} ← {price} د.ل
                </p>
              )}
              {priceUsd > 0 && (
                <p className="num mt-1 text-sm font-semibold">
                  سعر العميل بالدولار: {formatUsd(usdAfterDiscount(priceUsd, percent))}
                </p>
              )}
              {percent > 0 && price > 0 && (
                <p className="num mt-0.5 text-xs text-muted">
                  خصم {percent}%: {price} × {100 - percent}% = {Number(((price * (100 - percent)) / 100).toFixed(2))} ← {sale} د.ل · بالدولار {formatUsd(usdAfterDiscount(priceUsd, percent))}
                </p>
              )}
              {isOwner && costUsd > 0 && priceUsd > 0 && (
                <p className={`num mt-1 text-xs font-semibold ${profitUsd >= 0 ? "text-success" : "text-danger"}`}>
                  ربح القطعة بالدولار: {formatUsd(profitUsd)}
                  <span className="ms-1 font-normal text-muted">(سعر البيع بعد الخصم − تكلفة القطعة)</span>
                </p>
              )}
            </div>
            {isOwner && (
              <Field label="سعر التكلفة بالدولار (لحساب الأرباح)" htmlFor="costUsd" hint="لا يظهر للعملاء">
                <Input id="costUsd" inputMode="decimal" dir="ltr" className="num text-end" {...register("costUsd")} />
              </Field>
            )}
            <Field label="ينتهي العرض في (اختياري)" htmlFor="offerEndsAt" hint="يظهر عدّاد تنازلي في صفحة المنتج">
              <Input id="offerEndsAt" type="datetime-local" {...register("offerEndsAt")} />
            </Field>
            <div className="rounded-xl border border-border p-3 sm:col-span-2 xl:col-span-1">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">عروض شراء عدة قطع</p>
                  <p className="mt-1 text-xs leading-5 text-muted">أضف سعراً إجمالياً لكل كمية، مثل 2 أو 3 أو 4 قطع. يختار النظام أفضل سعر عند الشراء.</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ink"
                  disabled={quantityOfferRows.fields.length >= 10}
                  onClick={() => quantityOfferRows.append({ quantity: 2, priceUsd: "" as unknown as number })}
                >
                  <Plus size={16} aria-hidden />
                  إضافة كمية
                </Button>
              </div>
              {quantityOfferRows.fields.length === 0 ? (
                <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">لا توجد عروض كمية لهذا المنتج.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {quantityOfferRows.fields.map((row, index) => {
                    const quantity = Number(watchedQuantityOffers[index]?.quantity) || 0;
                    const offerPriceUsd = Number(watchedQuantityOffers[index]?.priceUsd) || 0;
                    const regularPriceUsd = usdAfterDiscount(priceUsd, percent) * quantity;
                    const error = e.quantityOffers?.[index];
                    return (
                      <div key={row.id} className="grid grid-cols-[1fr_1.4fr_auto] items-end gap-2">
                        <Field
                          label="عدد القطع"
                          htmlFor={`quantity-offer-quantity-${index}`}
                          error={error?.quantity?.message}
                        >
                          <Input
                            id={`quantity-offer-quantity-${index}`}
                            type="number"
                            min={2}
                            max={99}
                            inputMode="numeric"
                            className="num"
                            {...register(`quantityOffers.${index}.quantity`)}
                          />
                        </Field>
                        <Field
                          label="السعر الإجمالي بالدولار"
                          htmlFor={`quantity-offer-price-${index}`}
                          error={error?.priceUsd?.message}
                          hint={quantity > 1 ? `السعر العادي ${formatUsd(regularPriceUsd)}` : undefined}
                        >
                          <Input
                            id={`quantity-offer-price-${index}`}
                            inputMode="decimal"
                            dir="ltr"
                            className="num text-end"
                            {...register(`quantityOffers.${index}.priceUsd`)}
                          />
                        </Field>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`حذف عرض ${quantity} قطع`}
                          onClick={() => quantityOfferRows.remove(index)}
                        >
                          <X size={16} aria-hidden />
                        </Button>
                        {quantity > 1 && offerPriceUsd > 0 && (
                          <p className="num col-span-3 -mt-1 text-xs font-semibold text-success">
                            سعر المجموعة {formatUsd(offerPriceUsd)} · بالدينار {formatPrice(lydFromUsd(offerPriceUsd, rate))}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <Field
              label={watchedVariants.length ? "المخزون العام" : "الكمية في المخزون"}
              htmlFor="stock"
              error={e.stock?.message}
              hint={watchedVariants.length ? "المخزون السابق محفوظ هنا؛ أعد توزيعه على الألوان عند معرفة كمياتها." : undefined}
            >
              <Input id="stock" inputMode="numeric" className="num" {...register("stock")} />
            </Field>
            <Field
              label="حد إعادة الطلب"
              htmlFor="reorderThreshold"
              error={e.reorderThreshold?.message}
              hint="يظهر تنبيه عند وصول إجمالي المخزون إلى هذا الرقم أو أقل. أدخل 0 للتنبيه عند نفاد المخزون فقط."
            >
              <Input id="reorderThreshold" inputMode="numeric" className="num" {...register("reorderThreshold")} />
            </Field>
            <Field label="الضمان (شهر)" htmlFor="warrantyMonths">
              <Input id="warrantyMonths" inputMode="numeric" className="num" {...register("warrantyMonths")} />
            </Field>
          </div>
        </Panel>
        <Panel title="الظهور">
          <div className="flex flex-col gap-3 p-4 text-sm">
            <label className="flex items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-[var(--primary-strong)]" {...register("isActive")} />
              ظاهر في المتجر
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-[var(--primary-strong)]" {...register("isFeatured")} />
              منتج مميز (يظهر في الرئيسية)
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-[var(--primary-strong)]" {...register("showStockQuantity")} />
              إظهار الكمية المتبقية للعملاء
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-[var(--primary-strong)]" {...register("showInComingSoon")} />
              يظهر في «قريباً» عندما يكون مخفياً
            </label>
            <p className="text-xs leading-5 text-muted">يعرض المخزون المتبقي عند تفعيل خياره، ويظهر المنتج المخفي في «قريباً» عند تفعيل خياره أعلاه.</p>
          </div>
        </Panel>
        <FormMessage>{error}</FormMessage>
        {canEdit && <Button type="submit" size="lg" disabled={pending}>
          {pending ? "جارِ الحفظ…" : id ? "حفظ التعديلات" : "إضافة المنتج"}
        </Button>}
      </div>
      </fieldset>
    </form>
  );
}
