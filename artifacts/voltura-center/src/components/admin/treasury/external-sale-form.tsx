"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, CircleAlert, Plus, ReceiptText, ShieldCheck, Trash2 } from "lucide-react";
import { saveExternalSale, type ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { usdAfterDiscount } from "@/lib/currency";

type Product = {
  id: number;
  name: string;
  sku: string | null;
  stock: number;
  priceLyd: number;
  priceUsd: number;
  discountPercent: number;
  warrantyMonths: number;
  variants: { id: number; colorName: string; sku: string | null; stock: number }[];
};

type Account = { id: string; name: string; currency: "LYD" | "USD" };
type SaleLine = { key: number; productId: string; variantId: string; quantity: string; unitPrice: string; serialNumbersText: string };
type Currency = "LYD" | "USD";
type PaymentMethod = "cash" | "bank_transfer" | "onepay" | "lypay";

const currencyLabel: Record<Currency, string> = { LYD: "د.ل", USD: "$" };
const money = (value: number, currency: Currency) =>
  `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: currency === "USD" && Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)} ${currencyLabel[currency]}`;

function productSaleUnitPrice(product: Product, currency: Currency) {
  if (currency === "USD") {
    const price = usdAfterDiscount(product.priceUsd, product.discountPercent);
    return product.discountPercent > 0 ? String(price) : price.toFixed(2);
  }
  return (product.priceLyd * (1 - Math.max(0, product.discountPercent) / 100)).toFixed(2);
}

function emptyLine(key: number): SaleLine {
  return { key, productId: "", variantId: "none", quantity: "1", unitPrice: "", serialNumbersText: "" };
}

function serialNumbersFromText(value: string): string[] {
  return value.split(/\r?\n/).map((serial) => serial.trim()).filter(Boolean);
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
  const [currency, setCurrency] = useState<Currency>("LYD");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [accountId, setAccountId] = useState("");
  const [source, setSource] = useState<"social_page" | "in_person">("social_page");
  const [lines, setLines] = useState<SaleLine[]>([emptyLine(1)]);
  const [nextKey, setNextKey] = useState(2);
  const [reviewed, setReviewed] = useState(false);

  const electronicPayment = paymentMethod === "onepay" || paymentMethod === "lypay";
  const northAfricaAccount = accounts.find((account) => account.id === "north_africa_bank" && account.currency === "LYD");
  const compatibleAccounts = useMemo(() => accounts.filter((account) => {
    if (account.currency !== currency) return false;
    return paymentMethod === "cash"
      ? account.id === "cash_lyd" || account.id === "cash_usd"
      : paymentMethod === "bank_transfer"
        ? account.id !== "cash_lyd" && account.id !== "cash_usd"
        : account.id === "north_africa_bank";
  }), [accounts, currency, paymentMethod]);
  const submittedAccountId = electronicPayment ? "north_africa_bank" : accountId;
  const accountIsReady = electronicPayment
    ? Boolean(northAfricaAccount && currency === "LYD")
    : compatibleAccounts.some((account) => account.id === accountId);

  const serializedItems = useMemo(() => {
    return JSON.stringify(
      lines
        .filter((line) => line.productId && Number(line.quantity) > 0 && Number.isFinite(Number(line.unitPrice)))
        .map((line) => ({
          productId: Number(line.productId),
          variantId: line.variantId && line.variantId !== "none" ? Number(line.variantId) : null,
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
          serialNumbers: serialNumbersFromText(line.serialNumbersText),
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
    setAccountId("");
    setReviewed(false);
    setLines((current) => current.map((line) => {
      if (!line.productId) return line;
      const product = products.find((item) => item.id === Number(line.productId));
      if (!product) return { ...line, unitPrice: "" };
      return { ...line, unitPrice: productSaleUnitPrice(product, value) };
    }));
  }

  function changePaymentMethod(value: PaymentMethod) {
    setPaymentMethod(value);
    setAccountId("");
    setReviewed(false);
    if ((value === "onepay" || value === "lypay") && currency !== "LYD") changeCurrency("LYD");
  }

  function changeProduct(key: number, value: string) {
    const product = products.find((item) => item.id === Number(value));
    if (!product) {
      updateLine(key, { productId: "", variantId: "none", unitPrice: "", serialNumbersText: "" });
      return;
    }
    updateLine(key, {
      productId: value,
      variantId: product.variants.length ? "" : "none",
      unitPrice: productSaleUnitPrice(product, currency),
      serialNumbersText: "",
    });
  }

  function availableFor(product: Product, variantId: string) {
    if (!product.variants.length) return product.stock;
    if (!variantId || variantId === "none") return 0;
    return product.variants.find((variant) => variant.id === Number(variantId))?.stock ?? 0;
  }

  const selectedProducts = lines.map((line) => products.find((product) => product.id === Number(line.productId)));
  const hasInvalidLine = lines.some((line, index) => {
    const product = selectedProducts[index];
    if (!product || Number(line.quantity) < 1 || !Number.isInteger(Number(line.quantity)) || Number(line.unitPrice) <= 0) return true;
    if (product.variants.length > 0 && (!line.variantId || line.variantId === "none")) return true;
    const serialNumbers = serialNumbersFromText(line.serialNumbersText);
    if (serialNumbers.length !== Number(line.quantity) || serialNumbers.some((serial) => serial.length > 120)) return true;
    return Number(line.quantity) > availableFor(product, line.variantId);
  });
  const allSerials = lines.flatMap((line) => serialNumbersFromText(line.serialNumbersText).map((serial) => serial.toUpperCase()));
  const hasDuplicateSerials = new Set(allSerials).size !== allSerials.length;
  const canSubmit = !pending && !hasInvalidLine && !hasDuplicateSerials && accountIsReady && lines.length > 0;

  return (
    <form action={formAction} className="space-y-5" onChange={() => setReviewed(false)}>
      <input type="hidden" name="items" value={serializedItems} />
      <input type="hidden" name="idempotencyKey" value={state?.nextIdempotencyKey ?? initialIdempotencyKey} />

      <section className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-3 sm:p-5" aria-label="بيانات الزبون">
        <Field label="اسم الزبون" htmlFor="external-sale-customer-name">
          <Input id="external-sale-customer-name" name="customerName" autoComplete="name" minLength={3} maxLength={80} required />
        </Field>
        <Field label="رقم الهاتف" htmlFor="external-sale-customer-phone">
          <Input
            id="external-sale-customer-phone"
            name="customerPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+218 91 234 5678"
            dir="ltr"
            maxLength={24}
            required
          />
        </Field>
        <Field label="المدينة" htmlFor="external-sale-customer-city">
          <Input id="external-sale-customer-city" name="customerCity" autoComplete="address-level2" maxLength={80} required />
        </Field>
      </section>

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
            placeholder={source === "social_page" ? "مثال: صفحة Cyber Center" : "مثال: معرض شارع عمر المختار"}
            data-testid="input-sale-source-name"
          />
        </Field>
        <Field label="طريقة الدفع" htmlFor="external-sale-payment-method">
          <Select
            id="external-sale-payment-method"
            name="paymentMethod"
            value={paymentMethod}
            data-testid="select-sale-payment-method"
            onChange={(event) => changePaymentMethod(event.target.value as PaymentMethod)}
          >
            <option value="cash">نقداً</option>
            <option value="bank_transfer">تحويل مصرفي</option>
            <option value="onepay">ون باي (OnePay)</option>
            <option value="lypay">لي باي (LyPay)</option>
          </Select>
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
            <option value="USD" disabled={electronicPayment}>دولار أمريكي · USD</option>
          </Select>
        </Field>
        {electronicPayment ? (
          <div className="sm:col-span-2">
            <input type="hidden" name="accountId" value={submittedAccountId} />
            <p className="rounded-xl border border-primary-strong/20 bg-primary/5 p-3 text-sm">
              حساب الاستلام: <strong>{northAfricaAccount?.name ?? "مصرف شمال أفريقيا"}</strong>. تُسجل الدفعة بالدينار الليبي، ويستخدم النموذج أسعار الدينار المسجلة للمنتجات؛ راجع المجموع قبل التأكيد.
            </p>
          </div>
        ) : (
          <Field
            label="حساب استلام المبلغ"
            htmlFor="external-sale-account"
            hint={compatibleAccounts.length ? `تظهر الحسابات المناسبة لطريقة الدفع وبعملة ${currency}.` : `لا يوجد حساب مهيأ بعملة ${currency} لهذه الطريقة.`}
            className="sm:col-span-2"
          >
            <Select
              id="external-sale-account"
              name="accountId"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
                setReviewed(false);
              }}
              required
              data-testid="select-sale-account"
            >
              <option value="" disabled>اختر الحساب المناسب</option>
              {compatibleAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface" aria-labelledby="external-sale-lines-heading">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2/60 px-4 py-4 sm:px-5">
          <div>
            <h3 id="external-sale-lines-heading" className="font-semibold">الأصناف المباعة</h3>
            <p className="mt-1 text-xs text-muted">اختر لون المنتج عند توفر ألوان، أو سجّل المنتج مباشرةً إذا لم تكن له ألوان.</p>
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
            const available = product ? availableFor(product, line.variantId) : 0;
            const overStock = Boolean(product && Number(line.quantity) > available);
            const serialNumbers = serialNumbersFromText(line.serialNumbersText);
            const serialCount = serialNumbers.length;
            const serialError = serialCount !== Number(line.quantity)
              ? "يجب أن يساوي عدد الأرقام عدد القطع."
              : serialNumbers.some((serial) => serial.length > 120)
                ? "لا يتجاوز الرقم التسلسلي 120 حرفاً."
                : undefined;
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
                <div className={`grid gap-3 sm:grid-cols-2 ${product?.variants.length ? "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_0.7fr_0.9fr]" : "xl:grid-cols-[minmax(0,1.5fr)_0.7fr_0.9fr]"}`}>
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
                  {product?.variants.length ? (
                    <Field label="لون المنتج" htmlFor={`sale-variant-${line.key}`}>
                      <Select
                        id={`sale-variant-${line.key}`}
                        value={line.variantId}
                        required
                        data-testid={`select-sale-variant-${line.key}`}
                        onChange={(event) => updateLine(line.key, { variantId: event.target.value, serialNumbersText: "" })}
                      >
                        <option value="">اختر اللون</option>
                        {product.variants.map((variant) => (
                          <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>
                            {variant.colorName} · {variant.stock} متاح
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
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
                    <span>{product.warrantyMonths > 0 ? `الضمان: ${product.warrantyMonths} شهر` : "لا توجد مدة ضمان مسجلة لهذا المنتج"}</span>
                    <span className="num font-semibold" dir="ltr">
                      {money(Number(line.quantity || 0) * Number(line.unitPrice || 0), currency)}
                    </span>
                  </div>
                )}
                {product && (
                  <Field
                    className="mt-3"
                    label={`الأرقام التسلسلية · ${serialCount}/${Number(line.quantity) || 0}`}
                    htmlFor={`sale-serials-${line.key}`}
                    hint="اكتب رقماً واحداً في كل سطر، بعدد القطع المباعة."
                    error={serialError}
                  >
                    <textarea
                      id={`sale-serials-${line.key}`}
                      value={line.serialNumbersText}
                      onChange={(event) => updateLine(line.key, { serialNumbersText: event.target.value })}
                      rows={Math.max(2, Math.min(5, Number(line.quantity) || 2))}
                      dir="ltr"
                      spellCheck={false}
                      autoComplete="off"
                      placeholder={"SN-001\nSN-002"}
                      aria-invalid={Boolean(serialError)}
                      className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm leading-6 aria-[invalid=true]:border-danger focus:border-primary-strong focus:outline-none focus:ring-2 focus:ring-primary/20"
                      required
                    />
                  </Field>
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
          {hasDuplicateSerials && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
              لا تكرر الرقم التسلسلي نفسه في أكثر من قطعة.
            </p>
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
      {state?.ok && state.warrantyInvoiceId && (
        <Link
          href={`/admin/warranties/${state.warrantyInvoiceId}`}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-primary-strong/25 bg-primary/5 px-4 text-sm font-semibold text-primary-strong hover:bg-primary/10"
        >
          طباعة فاتورة الضمان{state.warrantyInvoiceNumber ? ` · ${state.warrantyInvoiceNumber}` : ""}
        </Link>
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
