"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, CircleAlert, Plus, ReceiptText, ShieldCheck, Trash2 } from "lucide-react";
import { saveExternalSale, type ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

type Product = {
  id: number;
  name: string;
  sku: string | null;
  stock: number;
  priceLyd: number;
  priceUsd: number;
  discountPercent: number;
  variants: { id: number; colorName: string; sku: string | null; stock: number }[];
};

type Account = { id: string; name: string; currency: "LYD" | "USD" };
type SaleLine = { key: number; productId: string; variantId: string; quantity: string; unitPrice: string };
type Currency = "LYD" | "USD";

const currencyLabel: Record<Currency, string> = { LYD: "د.ل", USD: "$" };
const money = (value: number, currency: Currency) =>
  `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ${currencyLabel[currency]}`;

function emptyLine(key: number): SaleLine {
  return { key, productId: "", variantId: "none", quantity: "1", unitPrice: "" };
}

export function ExternalSaleForm({
  products,
  accounts,
  defaultDate,
  idempotencyKey: initialIdempotencyKey,
}: {
  products: Product[];
  accounts: Account[];
  defaultDate: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(saveExternalSale, null as ActionResult | null);
  const [idempotencyKey, setIdempotencyKey] = useState(initialIdempotencyKey);
  const [currency, setCurrency] = useState<Currency>("LYD");
  const [source, setSource] = useState<"social_page" | "in_person">("social_page");
  const [lines, setLines] = useState<SaleLine[]>([emptyLine(1)]);
  const [nextKey, setNextKey] = useState(2);
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    if (state?.ok) setIdempotencyKey(crypto.randomUUID());
  }, [state]);

  const compatibleAccounts = useMemo(
    () => accounts.filter((account) => account.currency === currency),
    [accounts, currency],
  );

  const serializedItems = useMemo(() => {
    return JSON.stringify(
      lines
        .filter((line) => line.productId && Number(line.quantity) > 0 && Number.isFinite(Number(line.unitPrice)))
        .map((line) => ({
          productId: Number(line.productId),
          variantId: line.variantId === "none" ? null : Number(line.variantId),
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
        })),
    );
  }, [lines]);

  const total = lines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    const price = Number(line.unitPrice);
    return sum + (Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : 0);
  }, 0);

  function updateLine(key: number, patch: Partial<SaleLine>) {
    setReviewed(false);
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  function addLine() {
    setReviewed(false);
    setLines((current) => [...current, emptyLine(nextKey)]);
    setNextKey((current) => current + 1);
  }

  function removeLine(key: number) {
    setReviewed(false);
    setLines((current) => current.length > 1 ? current.filter((line) => line.key !== key) : current);
  }

  function changeCurrency(value: Currency) {
    setCurrency(value);
    setReviewed(false);
    setLines((current) => current.map((line) => {
      if (!line.productId) return line;
      const product = products.find((item) => item.id === Number(line.productId));
      if (!product) return { ...line, unitPrice: "" };
      const base = value === "LYD" ? product.priceLyd : product.priceUsd;
      const discounted = base * (1 - Math.max(0, product.discountPercent) / 100);
      return { ...line, unitPrice: discounted.toFixed(2) };
    }));
  }

  function changeProduct(key: number, value: string) {
    const product = products.find((item) => item.id === Number(value));
    if (!product) {
      updateLine(key, { productId: "", variantId: "none", unitPrice: "" });
      return;
    }
    const base = currency === "LYD" ? product.priceLyd : product.priceUsd;
    const discounted = base * (1 - Math.max(0, product.discountPercent) / 100);
    updateLine(key, { productId: value, variantId: "none", unitPrice: discounted.toFixed(2) });
  }

  function availableFor(product: Product, variantId: string) {
    if (variantId !== "none") {
      return product.variants.find((variant) => variant.id === Number(variantId))?.stock ?? 0;
    }
    const assignedStock = product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock), 0);
    return Math.max(0, product.stock - assignedStock);
  }

  const selectedProducts = lines.map((line) => products.find((product) => product.id === Number(line.productId)));
  const hasInvalidLine = lines.some((line, index) => {
    const product = selectedProducts[index];
    if (!product || Number(line.quantity) < 1 || !Number.isInteger(Number(line.quantity)) || Number(line.unitPrice) <= 0) return true;
    return Number(line.quantity) > availableFor(product, line.variantId);
  });
  const canSubmit = !pending && !hasInvalidLine && compatibleAccounts.length > 0 && lines.length > 0;

  return (
    <form action={formAction} className="space-y-5" onChange={() => setReviewed(false)}>
      <input type="hidden" name="items" value={serializedItems} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="مصدر البيع" htmlFor="external-sale-source">
          <Select
            id="external-sale-source"
            name="source"
            value={source}
            data-testid="select-sale-source"
            onChange={(event) => {
              const value = event.target.value as "social_page" | "in_person";
              setSource(value);
              setReviewed(false);
            }}
          >
            <option value="social_page">صفحة تواصل اجتماعي</option>
            <option value="in_person">بيع حضوري</option>
          </Select>
        </Field>
        <Field label={source === "social_page" ? "اسم الصفحة" : "الموقع أو الفرع"} htmlFor="external-sale-source-name" hint="اختياري">
          <Input
            id="external-sale-source-name"
            name="sourceName"
            placeholder={source === "social_page" ? "مثال: صفحة Voltura" : "مثال: معرض شارع عمر المختار"}
            data-testid="input-sale-source-name"
          />
        </Field>
        <Field label="تاريخ البيع" htmlFor="external-sale-date">
          <Input id="external-sale-date" name="saleDate" type="date" defaultValue={defaultDate} data-testid="input-sale-date" />
        </Field>
        <Field label="عملة البيع" htmlFor="external-sale-currency">
          <Select
            id="external-sale-currency"
            name="currency"
            value={currency}
            data-testid="select-sale-currency"
            onChange={(event) => changeCurrency(event.target.value as Currency)}
          >
            <option value="LYD">دينار ليبي · LYD</option>
            <option value="USD">دولار أمريكي · USD</option>
          </Select>
        </Field>
        <Field
          label="حساب استلام المبلغ"
          htmlFor="external-sale-account"
          hint={compatibleAccounts.length ? `تظهر الحسابات بعملة ${currency} فقط.` : `لا يوجد حساب مهيأ بعملة ${currency}.`}
          className="sm:col-span-2"
        >
          <Select id="external-sale-account" name="accountId" defaultValue="" required data-testid="select-sale-account">
            <option value="" disabled>اختر الحساب المناسب</option>
            {compatibleAccounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface" aria-labelledby="external-sale-lines-heading">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2/60 px-4 py-4 sm:px-5">
          <div>
            <h3 id="external-sale-lines-heading" className="font-semibold">الأصناف المباعة</h3>
            <p className="mt-1 text-xs text-muted">اختر اللون أو رصيد القطع غير الموزع على لون.</p>
          </div>
          <button
            type="button"
            onClick={addLine}
            data-testid="button-add-sale-line"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-primary-strong/25 bg-surface px-3 text-sm font-semibold text-primary-strong transition hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Plus size={16} aria-hidden />
            إضافة صنف
          </button>
        </header>

        <div className="space-y-3 p-3 sm:p-4">
          {lines.map((line, index) => {
            const product = products.find((item) => item.id === Number(line.productId));
            const unassigned = product
              ? Math.max(0, product.stock - product.variants.reduce((sum, variant) => sum + Math.max(0, variant.stock), 0))
              : 0;
            const available = product ? availableFor(product, line.variantId) : 0;
            const overStock = Boolean(product && Number(line.quantity) > available);
            return (
              <article key={line.key} className="rounded-xl border border-border bg-background p-3 sm:p-4" data-testid={`row-sale-line-${line.key}`}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted">الصنف {String(index + 1).padStart(2, "0")}</p>
                  <button
                    type="button"
                    onClick={() => removeLine(line.key)}
                    disabled={lines.length === 1}
                    aria-label={`حذف الصنف ${index + 1}`}
                    data-testid={`button-remove-sale-line-${line.key}`}
                    className="flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_0.7fr_0.9fr]">
                  <Field label="المنتج" htmlFor={`sale-product-${line.key}`} className="sm:col-span-2 xl:col-span-1">
                    <Select
                      id={`sale-product-${line.key}`}
                      value={line.productId}
                      data-testid={`select-sale-product-${line.key}`}
                      onChange={(event) => changeProduct(line.key, event.target.value)}
                    >
                      <option value="">اختر المنتج</option>
                      {products.map((item) => (
                        <option key={item.id} value={item.id} disabled={item.stock <= 0}>
                          {item.name}{item.sku ? ` · ${item.sku}` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="اللون / المخزون" htmlFor={`sale-variant-${line.key}`}>
                    <Select
                      id={`sale-variant-${line.key}`}
                      value={line.variantId}
                      disabled={!product}
                      data-testid={`select-sale-variant-${line.key}`}
                      onChange={(event) => updateLine(line.key, { variantId: event.target.value })}
                    >
                      <option value="none" disabled={!product || unassigned <= 0}>
                        بدون لون · {unassigned} متاح
                      </option>
                      {product?.variants.map((variant) => (
                        <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>
                          {variant.colorName} · {variant.stock} متاح
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="الكمية" htmlFor={`sale-quantity-${line.key}`} hint={product ? `المتاح: ${available}` : undefined}>
                    <Input
                      id={`sale-quantity-${line.key}`}
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={line.quantity}
                      aria-invalid={overStock}
                      data-testid={`input-sale-quantity-${line.key}`}
                      onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                    />
                  </Field>
                  <Field label={`سعر البيع للوحدة · ${currency}`} htmlFor={`sale-price-${line.key}`}>
                    <Input
                      id={`sale-price-${line.key}`}
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      dir="ltr"
                      className="text-end"
                      value={line.unitPrice}
                      data-testid={`input-sale-price-${line.key}`}
                      onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                    />
                  </Field>
                </div>
                {product && (
                  <div className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${overStock ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"}`}>
                    <span>{product.sku ? `رمز الصنف: ${product.sku}` : "لا يوجد رمز صنف"}</span>
                    <span className="num font-semibold" dir="ltr">
                      {money(Number(line.quantity || 0) * Number(line.unitPrice || 0), currency)}
                    </span>
                  </div>
                )}
              </article>
            );
          })}
          {!products.length && (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-semibold">لا توجد منتجات متاحة للبيع</p>
              <p className="mt-1 text-xs text-muted">أضف المنتجات إلى المخزون قبل تسجيل البيع الخارجي.</p>
            </div>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-primary-strong/20 bg-primary/5" aria-label="ملخص البيع">
        <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <ReceiptText size={19} aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold">ملخص العملية قبل اعتمادها</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                {lines.filter((line) => line.productId).length} أصناف · {lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0)} قطعة
              </p>
            </div>
          </div>
          <p className="num text-2xl font-bold tracking-tight text-primary-strong" dir="ltr" data-testid="text-sale-total">
            {money(total, currency)}
          </p>
        </div>
        <div className="flex items-start gap-2 border-t border-primary-strong/15 bg-surface/70 px-4 py-3 text-xs leading-5 text-muted sm:px-5">
          <ShieldCheck className="mt-0.5 shrink-0 text-primary-strong" size={15} aria-hidden />
          <p>راجع الكميات والأسعار والحساب أعلاه. لن يُخصم المخزون إلا بعد ضغط زر تأكيد البيع.</p>
        </div>
      </section>

      {state && (
        <FormMessage tone={state.ok ? "success" : "danger"}>
          {state.ok ? <span className="inline-flex items-center gap-2"><Check size={16} aria-hidden />{state.message}</span> : state.message}
        </FormMessage>
      )}

      {!reviewed ? (
        <Button
          type="button"
          onClick={() => setReviewed(true)}
          disabled={!canSubmit || !products.length}
          data-testid="button-review-external-sale"
          className="w-full sm:w-auto"
        >
          <span className="inline-flex items-center gap-2">مراجعة البيع <ChevronDown size={16} aria-hidden /></span>
        </Button>
      ) : (
        <div className="space-y-3 rounded-2xl border border-warning/35 bg-warning/5 p-4" role="group" aria-label="تأكيد تسجيل البيع">
          <div className="flex items-start gap-2 text-sm leading-6">
            <CircleAlert size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden />
            <p>سيُسجّل البيع بقيمة <strong className="num" dir="ltr">{money(total, currency)}</strong> ويُخصم المخزون وفق الكميات المحددة.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={!canSubmit} data-testid="button-confirm-external-sale">
              {pending ? "جارٍ تسجيل البيع…" : "تأكيد البيع وخصم المخزون"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setReviewed(false)} data-testid="button-edit-external-sale">
              العودة للتعديل
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
