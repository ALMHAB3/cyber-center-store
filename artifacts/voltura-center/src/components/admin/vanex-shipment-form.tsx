"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, PackagePlus } from "lucide-react";
import { createVanexShipmentForOrder, getVanexShipmentDraft } from "@/app/actions/vanex";
import type { VanexCity } from "@/lib/vanex-shipping-core";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

type Draft = {
  orderNumber: string;
  customerName: string;
  recipientNumber: string;
  address: string;
  quantity: number;
  description: string;
  productPrice: number;
  currency: "LYD" | "USD";
  prepaid: boolean;
};

const selectClass = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";

export function VanexShipmentForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cities, setCities] = useState<VanexCity[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cityId, setCityId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [phone, setPhone] = useState("");
  const [deliveryPaidBy, setDeliveryPaidBy] = useState("customer");
  const [commissionPaidBy, setCommissionPaidBy] = useState("customer");
  const [extraSizePaidBy, setExtraSizePaidBy] = useState("customer");
  const [dimensions, setDimensions] = useState({ lengthCm: "", widthCm: "", heightCm: "" });
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedCity = cities.find((city) => String(city.id) === cityId) ?? null;
  const selectedLocation = selectedCity?.locations.find((location) => String(location.id) === locationId) ?? null;
  const destinationFee = selectedLocation?.deliveryFee ?? selectedCity?.deliveryFee ?? null;

  function loadDraft() {
    setMessage(null);
    startTransition(async () => {
      const result = await getVanexShipmentDraft(orderId);
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setCities(result.cities);
      setDraft(result.draft);
      setPhone(result.draft.recipientNumber);
      setDeliveryPaidBy(result.draft.prepaid ? "market" : "customer");
      setCommissionPaidBy(result.draft.prepaid ? "market" : "customer");
      setExtraSizePaidBy(result.draft.prepaid ? "market" : "customer");
      setCityId("");
      setLocationId("");
      setNotes("");
      setDimensions({ lengthCm: "", widthCm: "", heightCm: "" });
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    if (!window.confirm(`سيُنشئ هذا الإجراء شحنة حقيقية لدى فانكس للطلب ${draft.orderNumber}. راجع الوجهة والأبعاد والمبلغ قبل المتابعة.`)) return;

    const formData = new FormData();
    formData.set("cityId", cityId);
    formData.set("locationId", locationId);
    formData.set("phone", phone);
    formData.set("deliveryPaidBy", deliveryPaidBy);
    formData.set("commissionPaidBy", commissionPaidBy);
    formData.set("extraSizePaidBy", extraSizePaidBy);
    formData.set("lengthCm", dimensions.lengthCm);
    formData.set("widthCm", dimensions.widthCm);
    formData.set("heightCm", dimensions.heightCm);
    formData.set("notes", notes);
    setMessage(null);

    startTransition(async () => {
      const result = await createVanexShipmentForOrder(orderId, formData);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok || result.packageCode || result.uncertain) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {!draft ? (
        <>
          <p className="text-sm leading-6 text-muted">
            أنشئ شحنة فانكس بعد تجهيز الطلب. تُحفظ خانة التتبع باسم المزوّد ورمز الشحنة، ولا تتغير حالة الطلب تلقائياً.
          </p>
          <Button type="button" variant="outline" onClick={loadDraft} disabled={pending} className="w-fit">
            {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ تحميل مدن فانكس…</> : <><PackagePlus size={16} aria-hidden /> إعداد شحنة فانكس</>}
          </Button>
        </>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <div className="rounded-xl bg-surface-2 p-3 text-sm leading-6">
            <p><span className="text-muted">الطلب:</span> <span className="font-semibold">{draft.orderNumber}</span></p>
            <p><span className="text-muted">المستلم:</span> {draft.customerName}</p>
            <p><span className="text-muted">العنوان:</span> {draft.address}</p>
            <p><span className="text-muted">المحتويات:</span> {draft.description} · {draft.quantity} قطعة</p>
          </div>

          {draft.prepaid ? (
            <p className="rounded-xl bg-success/10 p-3 text-sm text-success">
              الطلب مدفوع مسبقاً؛ لن يُطلب ثمن المنتجات عند التسليم وستكون رسوم التوصيل على المتجر.
            </p>
          ) : (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p className="font-semibold">مبلغ المنتجات المطلوب تحصيله</p>
              <p className="mt-1 text-lg font-bold" dir="ltr">
                {draft.productPrice.toFixed(2)} {draft.currency === "USD" ? "USD" : "د.ل"}
              </p>
              {draft.currency === "USD" && <p className="mt-1 text-xs text-warning">سيُرسل المبلغ كتحصيل بالدولار مع ملاحظة «تخليص دولار».</p>}
              <p className="mt-1 text-xs leading-5 text-muted">المبلغ محسوب من سجل الطلب ولا يمكن تغييره من هذا النموذج.</p>
            </div>
          )}

          <Field label="مدينة فانكس" htmlFor={`vanex-city-${orderId}`}>
            <select id={`vanex-city-${orderId}`} value={cityId} onChange={(event) => { setCityId(event.target.value); setLocationId(""); }} className={selectClass} required>
              <option value="">اختر المدينة</option>
              {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
          </Field>

          {selectedCity?.locations.length ? (
            <Field label="المنطقة" htmlFor={`vanex-location-${orderId}`}>
              <select id={`vanex-location-${orderId}`} value={locationId} onChange={(event) => setLocationId(event.target.value)} className={selectClass}>
                <option value="">استخدم سعر المدينة</option>
                {selectedCity.locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}{location.deliveryFee !== null ? ` · ${location.deliveryFee} د.ل` : ""}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          {destinationFee !== null && (
            <p className="rounded-xl bg-surface-2 p-3 text-xs leading-5 text-muted">
              السعر الأساسي حسب وجهة فانكس: <strong className="num">{destinationFee} د.ل</strong>. قد تختلف الرسوم النهائية بسبب أبعاد الطرد أو عمولة التحصيل.
            </p>
          )}

          <Field label="هاتف المستلم" htmlFor={`vanex-phone-${orderId}`}>
            <Input id={`vanex-phone-${orderId}`} value={phone} onChange={(event) => setPhone(event.target.value.slice(0, 24))} inputMode="tel" dir="ltr" required />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            {([
              ["lengthCm", "الطول (سم)"],
              ["widthCm", "العرض (سم)"],
              ["heightCm", "الارتفاع (سم)"],
            ] as const).map(([key, label]) => (
              <Field key={key} label={label} htmlFor={`vanex-${key}-${orderId}`}>
                <Input
                  id={`vanex-${key}-${orderId}`}
                  type="number"
                  min={1}
                  max={300}
                  step={1}
                  inputMode="numeric"
                  value={dimensions[key]}
                  onChange={(event) => setDimensions((current) => ({ ...current, [key]: event.target.value }))}
                  required
                />
              </Field>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="رسوم التوصيل على" htmlFor={`vanex-delivery-${orderId}`}>
              <select id={`vanex-delivery-${orderId}`} value={draft.prepaid ? "market" : deliveryPaidBy} onChange={(event) => setDeliveryPaidBy(event.target.value)} className={selectClass} disabled={draft.prepaid}>
                <option value="customer">الزبون</option>
                <option value="market">المتجر</option>
                <option value="half">مناصفة</option>
              </select>
            </Field>
            <Field label="عمولة التحصيل على" htmlFor={`vanex-commission-${orderId}`}>
              <select id={`vanex-commission-${orderId}`} value={draft.prepaid ? "market" : commissionPaidBy} onChange={(event) => setCommissionPaidBy(event.target.value)} className={selectClass} disabled={draft.prepaid}>
                <option value="customer">الزبون</option>
                <option value="market">المتجر</option>
              </select>
            </Field>
          </div>

          <Field label="رسوم الحجم الزائد على" htmlFor={`vanex-extra-size-${orderId}`}>
            <select id={`vanex-extra-size-${orderId}`} value={draft.prepaid ? "market" : extraSizePaidBy} onChange={(event) => setExtraSizePaidBy(event.target.value)} className={selectClass} disabled={draft.prepaid}>
              <option value="customer">الزبون</option>
              <option value="market">المتجر</option>
            </select>
          </Field>

          <Field label="ملاحظات لفانكس" htmlFor={`vanex-notes-${orderId}`}>
            <textarea id={`vanex-notes-${orderId}`} value={notes} onChange={(event) => setNotes(event.target.value.slice(0, 500))} maxLength={500} rows={2} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
          </Field>

          {message && <FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !cityId}>
              {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ إنشاء شحنة فانكس…</> : <><PackagePlus size={16} aria-hidden /> إنشاء شحنة فانكس</>}
            </Button>
            <a href="https://vanex.ly/tracking" target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-muted hover:bg-surface-2">
              تتبع فانكس <ExternalLink size={15} aria-hidden />
            </a>
          </div>
        </form>
      )}

      {!draft && message && <FormMessage tone="danger">{message.text}</FormMessage>}
    </div>
  );
}
