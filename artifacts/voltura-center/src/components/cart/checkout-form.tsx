"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Banknote, Loader2, Smartphone, Ticket, Wallet } from "lucide-react";
import { checkoutSchema, type CheckoutInput } from "@/lib/validation";
import { deliveryNote, deliveryRegions, paymentMethods, type DeliveryRegion } from "@/lib/site";
import { PaymentInstructions } from "@/components/cart/payment-instructions";
import { formatPrice } from "@/lib/format";
import { imageUrl } from "@/lib/images";
import { formatLibyanNationalDigits, libyanNationalDigits } from "@/lib/phone";
import { useCart } from "@/components/store/cart-provider";
import { useMoney } from "@/components/store/currency-provider";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { checkCoupon, placeOrder } from "@/app/actions/checkout";
import { cn } from "@/lib/cn";
import { useCartProducts } from "./use-cart-products";

type City = { id: number; name: string; region: DeliveryRegion };
type CheckoutPaymentMethod = CheckoutInput["paymentMethod"];

const checkoutPaymentMethods: CheckoutPaymentMethod[] = ["cash", "onepay", "lypay"];
const paymentIcons: Record<CheckoutPaymentMethod, typeof Banknote> = {
  cash: Banknote,
  onepay: Smartphone,
  lypay: Wallet,
};

function normalizeCity(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[ى]/g, "ي")
    .replace(/[ة]/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ar");
}

export function CheckoutForm({
  cities,
  defaults,
}: {
  cities: City[];
  defaults: { name: string; phone: string };
}) {
  const router = useRouter();
  const { lines, clear } = useCart();
  const { items, loading, saleTotal, stockIssues, subtotalDisplay, saleDisplay, discountDisplay } = useCartProducts();
  const money = useMoney();
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [couponMessage, setCouponMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [checkingCoupon, startCoupon] = useTransition();

  const form = useForm<CheckoutInput>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      customerName: defaults.name,
      phone: defaults.phone,
      cityId: "",
      cityName: "",
      address: "",
      notes: "",
      paymentMethod: "cash",
    },
  });
  const { register, handleSubmit, formState, control, setValue } = form;
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [citySuggestionsOpen, setCitySuggestionsOpen] = useState(false);
  const [activeCityIndex, setActiveCityIndex] = useState(0);
  const phoneValue = useWatch({ control, name: "phone" }) ?? "";
  const phoneRegistration = register("phone");
  const phoneDigits = libyanNationalDigits(phoneValue);
  const cityName = (useWatch({ control, name: "cityName" }) ?? "").trim();
  const cityIdValue = useWatch({ control, name: "cityId" }) ?? "";
  const cityNameRegistration = register("cityName");
  const cityIdRegistration = register("cityId");
  const normalizedCityQuery = normalizeCity(cityName);
  const citySuggestions = normalizedCityQuery
    ? cities
        .filter((candidate) => normalizeCity(candidate.name).includes(normalizedCityQuery))
        .sort((a, b) => Number(normalizeCity(b.name).startsWith(normalizedCityQuery)) - Number(normalizeCity(a.name).startsWith(normalizedCityQuery)))
        .slice(0, 8)
    : [];
  const cityId = cityIdValue ? Number(cityIdValue) : null;
  const payment = useWatch({ control, name: "paymentMethod" });
  const city = cityId === null ? undefined : cities.find((c) => c.id === cityId);
  const couponDiscount = coupon ? Math.min(coupon.discount, saleTotal) : 0;
  // Delivery is not charged at checkout ("calculated with the price").
  const total = saleTotal - couponDiscount; // dinars: what the order is charged
  const totalDisplay = saleDisplay - money.toDisplay(couponDiscount);
  const errors = formState.errors;

  function selectCity(selectedCity: City) {
    setValue("cityName", selectedCity.name, { shouldDirty: true, shouldValidate: true });
    setValue("cityId", String(selectedCity.id), { shouldDirty: true, shouldValidate: true });
    setCitySuggestionsOpen(false);
    setActiveCityIndex(0);
  }

  function applyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    startCoupon(async () => {
      const res = await checkCoupon(code, saleTotal);
      if (res.valid && res.code) {
        setCoupon({ code: res.code, discount: res.discount ?? 0 });
        setCouponMessage({ ok: true, text: `${res.message}: وفّرت ${money.amount(res.discount ?? 0)}` });
      } else {
        setCoupon(null);
        setCouponMessage({ ok: false, text: res.message });
      }
    });
  }

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    start(async () => {
      const res = await placeOrder({ ...values, couponCode: coupon?.code }, lines);
      if (!res.ok) {
        setServerError(res.message);
        if (res.message.includes("كود الخصم")) setCoupon(null);
        return;
      }
      clear();
      router.replace(`/order/${res.orderId}?new=1`);
    });
  });

  if (!loading && !lines.length && !pending) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-border bg-surface px-4 py-20 text-center">
        <h2 className="text-lg font-bold">سلتك فارغة</h2>
        <LinkButton href="/products">ابدأ التسوق</LinkButton>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_400px]">
      <div className="flex flex-col gap-6">
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="mb-4 text-lg font-bold">بيانات التوصيل</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="الاسم الكامل" htmlFor="customerName" error={errors.customerName?.message}>
              <Input id="customerName" autoComplete="name" aria-invalid={!!errors.customerName} {...register("customerName")} />
            </Field>
            <Field
              label="رقم الهاتف"
              htmlFor="phone"
              error={errors.phone?.message}
            >
              <div className="relative" dir="ltr">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 start-0 z-10 flex items-center rounded-s-xl border-e border-border bg-surface-2 px-3.5 text-sm font-semibold text-muted"
                  dir="ltr"
                >
                  +218
                </span>
                <Input
                  {...phoneRegistration}
                  id="phone"
                  type="tel"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="91 234 5678"
                  className="num ps-[4.6rem] text-start"
                  aria-invalid={!!errors.phone}
                  value={phoneFocused ? phoneDigits : formatLibyanNationalDigits(phoneDigits)}
                  onChange={(event) => {
                    const digits = libyanNationalDigits(event.currentTarget.value);
                    setValue("phone", digits ? `+218${digits}` : "", { shouldDirty: true, shouldValidate: true });
                  }}
                  onFocus={() => setPhoneFocused(true)}
                  onBlur={(event) => {
                    phoneRegistration.onBlur(event);
                    setPhoneFocused(false);
                  }}
                />
              </div>
            </Field>
            <Field label="المدينة" htmlFor="cityName" error={errors.cityName?.message ?? errors.cityId?.message}>
              <div className="relative">
                <Input
                  {...cityNameRegistration}
                  id="cityName"
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={citySuggestionsOpen && !!cityName}
                  aria-controls="checkout-city-suggestions"
                  aria-activedescendant={citySuggestionsOpen && citySuggestions[activeCityIndex]
                    ? `checkout-city-option-${citySuggestions[activeCityIndex].id}`
                    : undefined}
                  aria-invalid={!!errors.cityName || !!errors.cityId}
                  placeholder="اكتب اسم المدينة"
                  onChange={(event) => {
                    cityNameRegistration.onChange(event);
                    setValue("cityId", "", { shouldDirty: true, shouldValidate: true });
                    setCitySuggestionsOpen(true);
                    setActiveCityIndex(0);
                  }}
                  onFocus={() => setCitySuggestionsOpen(true)}
                  onBlur={(event) => {
                    cityNameRegistration.onBlur(event);
                    setCitySuggestionsOpen(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setCitySuggestionsOpen(false);
                      return;
                    }
                    if (!citySuggestions.length) return;
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setCitySuggestionsOpen(true);
                      setActiveCityIndex((index) => Math.min(index + 1, citySuggestions.length - 1));
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setCitySuggestionsOpen(true);
                      setActiveCityIndex((index) => Math.max(index - 1, 0));
                    } else if (event.key === "Enter" && citySuggestionsOpen) {
                      event.preventDefault();
                      selectCity(citySuggestions[activeCityIndex] ?? citySuggestions[0]);
                    }
                  }}
                />
                {citySuggestionsOpen && cityName && (
                  <ul
                    id="checkout-city-suggestions"
                    role="listbox"
                    aria-label="المدن المطابقة"
                    className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl"
                  >
                    {citySuggestions.length ? citySuggestions.map((candidate, index) => (
                      <li key={candidate.id} role="presentation">
                        <button
                          id={`checkout-city-option-${candidate.id}`}
                          type="button"
                          role="option"
                          aria-selected={index === activeCityIndex}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectCity(candidate)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-sm",
                            index === activeCityIndex ? "bg-surface-2 font-semibold" : "hover:bg-surface-2",
                          )}
                        >
                          <span>{candidate.name}</span>
                          <span className="text-xs text-muted">{deliveryRegions[candidate.region].label}</span>
                        </button>
                      </li>
                    )) : (
                      <li className="px-3 py-2 text-sm text-muted">لا توجد مدينة مطابقة؛ يمكنك كتابة اسم مدينة أخرى.</li>
                    )}
                  </ul>
                )}
                <input type="hidden" {...cityIdRegistration} />
              </div>
            </Field>
            <Field label="مدة التوصيل المتوقعة" htmlFor="days">
              <p id="days" className="flex h-11 items-center rounded-xl bg-surface-2 px-3.5 text-sm text-muted">
                {city ? deliveryRegions[city.region].days : cityName ? "سيتم تأكيد المدة عند التواصل" : "تظهر بعد كتابة المدينة"}
              </p>
            </Field>
            <Field label="العنوان بالتفصيل" htmlFor="address" error={errors.address?.message} className="sm:col-span-2">
              <Textarea id="address" rows={2} placeholder="المنطقة، الشارع، أقرب معلم" aria-invalid={!!errors.address} {...register("address")} />
            </Field>
            <Field label="ملاحظات (اختياري)" htmlFor="notes" className="sm:col-span-2">
              <Input id="notes" placeholder="مثال: الاتصال قبل الوصول" {...register("notes")} />
            </Field>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="mb-4 text-lg font-bold">طريقة الدفع</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="طريقة الدفع">
            {checkoutPaymentMethods.map((key) => {
              const Icon = paymentIcons[key];
              const active = payment === key;
              return (
                <label
                  key={key}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3.5 transition-colors",
                    active ? "border-primary-strong bg-primary/10" : "border-border hover:border-primary-strong/50",
                  )}
                >
                  <input type="radio" value={key} className="sr-only" {...register("paymentMethod")} />
                  <span className={cn("flex size-10 items-center justify-center rounded-lg", active ? "bg-ink text-primary" : "bg-surface-2 text-muted")}>
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="text-sm font-semibold">{paymentMethods[key].label}</span>
                </label>
              );
            })}
          </div>
          <PaymentInstructions method={payment} showAccount={false} />
        </section>
      </div>

      <aside className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-32">
        <h2 className="text-lg font-bold">ملخص الطلب</h2>
        {loading && !items.length ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : (
          <ul className="flex max-h-64 flex-col gap-3 overflow-y-auto">
            {items.map(({ product, quantity, variant, variantId }) => (
              <li key={`${product.id}:${variantId ?? "none"}`} className="flex items-center gap-3">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                  {(variant?.image_path ?? product.image) && (
                    <Image src={imageUrl(variant?.image_path ?? product.image)!} alt="" fill sizes="56px" className="object-cover" />
                  )}
                  <span className="num absolute -top-0 end-0 rounded-bl-lg bg-ink px-1.5 text-[11px] font-bold text-primary">{quantity}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="line-clamp-2 block">{product.name}</span>
                  {(variant?.color_name || (product.has_variants && variantId === null)) && (
                    <span className="mt-0.5 block text-xs text-muted">
                      {variant?.color_name ? `اللون: ${variant.color_name}` : "بدون لون محدد"}
                    </span>
                  )}
                </span>
                <span className="num text-sm font-semibold">{money.format(money.saleValue(product.sale_price, product.price_usd, product.discount_percent) * quantity)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <label htmlFor="coupon" className="sr-only">
            كود الخصم
          </label>
          <div className="relative flex-1">
            <Ticket size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-muted" aria-hidden />
            <Input
              id="coupon"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="كود الخصم"
              dir="ltr"
              className="ps-9 text-end uppercase"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyCoupon();
                }
              }}
            />
          </div>
          <Button variant="outline" onClick={applyCoupon} disabled={checkingCoupon || !couponInput.trim()}>
            {checkingCoupon ? <Loader2 size={16} className="animate-spin" /> : "تطبيق"}
          </Button>
        </div>
        {couponMessage && <p className={cn("text-xs", couponMessage.ok ? "text-success" : "text-danger")}>{couponMessage.text}</p>}

        <dl className="num flex flex-col gap-2 border-t border-border pt-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">المجموع</dt>
            <dd>{money.format(subtotalDisplay)}</dd>
          </div>
          {discountDisplay > 0 && (
            <div className="flex justify-between text-success">
              <dt>خصم المنتجات</dt>
              <dd>- {money.format(discountDisplay)}</dd>
            </div>
          )}
          {couponDiscount > 0 && (
            <div className="flex justify-between text-success">
              <dt>كود الخصم ({coupon?.code})</dt>
              <dd>- {money.amount(couponDiscount)}</dd>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <dt className="text-muted">رسوم التوصيل (غير مشمولة في الإجمالي)</dt>
            <dd className="text-xs font-semibold leading-5">{deliveryNote}</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2 text-lg font-bold">
            <dt>إجمالي المنتجات (بدون التوصيل)</dt>
            <dd>{money.format(totalDisplay)}</dd>
          </div>
          {money.isUsd && (
            <div className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold">
              <dt>المبلغ المطلوب بالدينار</dt>
              <dd>{formatPrice(total)}</dd>
            </div>
          )}
        </dl>

        <FormMessage>{serverError}</FormMessage>
        {stockIssues.length > 0 && <FormMessage>بعض الكميات غير متوفرة. عدّلها من السلة.</FormMessage>}
        <Button type="submit" size="lg" disabled={pending || loading || stockIssues.length > 0 || !items.length}>
          {pending ? <Loader2 size={18} className="animate-spin" aria-hidden /> : null}
          تأكيد الطلب
        </Button>
        <p className="text-center text-xs leading-5 text-muted">بعد التأكيد سننقلك إلى واتساب لإرسال تفاصيل الطلب وتأكيده معنا.</p>
      </aside>
    </form>
  );
}
