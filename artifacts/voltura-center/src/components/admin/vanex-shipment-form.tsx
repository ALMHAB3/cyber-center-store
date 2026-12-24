"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, PackagePlus } from "lucide-react";
import { createVanexShipment, getVanexShipmentDraft } from "@/app/actions/vanex";
import type { VanexLocationOption } from "@/lib/vanex-api";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

type Draft = {
  orderNumber: string;
  customerName: string;
  recipientPhone: string;
  address: string;
  description: string;
  quantity: number;
  goodsPrice: number;
  paymentCurrency: "LYD" | "USD";
  foreignTotalAmount: number | null;
  prepaid: boolean;
  notes: string;
};

export function VanexShipmentForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [locations, setLocations] = useState<VanexLocationOption[]>([]);
  const [destination, setDestination] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [paidBy, setPaidBy] = useState("customer");
  const [commissionBy, setCommissionBy] = useState("customer");
  const [extraSizeBy, setExtraSizeBy] = useState("customer");
  const [mapUrl, setMapUrl] = useState("");
  const [stickerNotes, setStickerNotes] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function loadDraft() {
    setMessage(null);
    startTransition(async () => {
      const result = await getVanexShipmentDraft(orderId);
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setLocations(result.locations);
      setDraft(result.draft);
      setRecipientPhone(result.draft.recipientPhone);
      setPaidBy(result.draft.prepaid ? "market" : "customer");
      setDestination("");
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    if (!window.confirm(`سيُنشئ هذا الإجراء شحنة حقيقية لدى Vanex للطلب ${draft.orderNumber}. راجع المدينة والمبلغ والأبعاد قبل المتابعة.`)) return;
    setMessage(null);
    const formData = new FormData();
    formData.set("destination", destination);
    formData.set("recipientPhone", recipientPhone);
    formData.set("paidBy", paidBy);
    formData.set("commissionBy", commissionBy);
    formData.set("extraSizeBy", extraSizeBy);
    formData.set("length", length);
    formData.set("width", width);
    formData.set("height", height);
    formData.set("mapUrl", mapUrl);
    formData.set("stickerNotes", stickerNotes);

    startTransition(async () => {
      const result = await createVanexShipment(orderId, formData);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok || result.packageCode || result.uncertain) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {!draft ? (
        <>
          <p className="text-sm leading-6 text-muted">
            أنشئ الشحنة يدوياً بعد تجهيز الطلب. سيُرسل الطلب إلى Vanex مرة واحدة، ويُحفظ رمز الشحنة في خانة التتبع العامة.
          </p>
          <Button type="button" variant="outline" onClick={loadDraft} disabled={pending} className="w-fit">
            {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ تحميل المدن…</> : <><PackagePlus size={16} aria-hidden /> إعداد شحنة Vanex</>}
          </Button>
        </>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <div className="rounded-xl bg-surface-2 p-3 text-sm leading-6">
            <p><span className="text-muted">الطلب:</span> <span className="font-semibold">{draft.orderNumber}</span></p>
            <p><span className="text-muted">المستلم:</span> {draft.customerName}</p>
            <p><span className="text-muted">العنوان:</span> {draft.address}</p>
            <p><span className="text-muted">المحتويات:</span> {draft.description} · إجمالي القطع {draft.quantity}</p>
          </div>

          {draft.prepaid && (
            <p className="rounded-xl bg-success/10 p-3 text-sm text-success">
              الطلب مدفوع مسبقاً؛ سعر البضائع لدى Vanex صفر، ورسوم التوصيل على المتجر افتراضياً.
            </p>
          )}

          <Field label="هاتف المستلم" htmlFor={`vanex-phone-${orderId}`}>
            <Input
              id={`vanex-phone-${orderId}`}
              value={recipientPhone}
              onChange={(event) => setRecipientPhone(event.target.value.slice(0, 40))}
              inputMode="tel"
              dir="ltr"
              required
            />
          </Field>

          <Field label="مدينة أو منطقة Vanex" htmlFor={`vanex-destination-${orderId}`} hint="تختلف معرفات المدن حسب منطقة الإرسال في حساب Vanex.">
            <select
              id={`vanex-destination-${orderId}`}
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              required
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
            >
              <option value="">اختر المدينة أو المنطقة</option>
              {locations.map((location) => (
                <option key={location.key} value={location.key}>
                  {location.label}{location.price !== null ? ` · السعر الأساسي ${location.price} د.ل` : ""}
                </option>
              ))}
            </select>
          </Field>

          <div className="rounded-xl border border-border p-3">
            {draft.paymentCurrency === "USD" && !draft.prepaid && draft.foreignTotalAmount !== null ? (
              <>
                <p className="text-sm font-semibold">المبلغ الذي يحصّله Vanex بالدولار</p>
                <p className="mt-1 text-lg font-bold" dir="ltr">{draft.foreignTotalAmount.toFixed(2)} USD</p>
                <p className="mt-2 text-xs leading-5 text-muted">
                  القيمة المحاسبية المسجلة بالدينار: {draft.goodsPrice.toFixed(2)} د.ل. سيرسل النظام العملة الأجنبية باستخدام حقول Vanex المخصصة لها.
                </p>
                <p className="mt-1 text-xs leading-5 text-warning">
                  يتطلب تحصيل الدولار تفعيل خدمة العملة الأجنبية من Vanex؛ تُسوّى هذه المبالغ في رصيد مستقل.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">قيمة البضائع لدى Vanex بالدينار</p>
                <p className="mt-1 text-lg font-bold">{draft.prepaid ? "0.00" : draft.goodsPrice.toFixed(2)} د.ل</p>
                <p className="mt-1 text-xs leading-5 text-muted">
                  تُحسب من الطلب المحفوظ على الخادم، ولا يمكن تغيير مبلغ الطلب من هذا النموذج. رسوم Vanex النهائية تعتمد أيضاً على الأبعاد والوجهة.
                </p>
              </>
            )}
          </div>

          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold">أبعاد الطرد بالسنتيمتر</legend>
            <div className="grid grid-cols-3 gap-2">
              <Field label="الطول" htmlFor={`vanex-length-${orderId}`}>
                <Input id={`vanex-length-${orderId}`} type="number" min="1" step="1" value={length} onChange={(event) => setLength(event.target.value)} dir="ltr" required />
              </Field>
              <Field label="العرض" htmlFor={`vanex-width-${orderId}`}>
                <Input id={`vanex-width-${orderId}`} type="number" min="1" step="1" value={width} onChange={(event) => setWidth(event.target.value)} dir="ltr" required />
              </Field>
              <Field label="الارتفاع" htmlFor={`vanex-height-${orderId}`}>
                <Input id={`vanex-height-${orderId}`} type="number" min="1" step="1" value={height} onChange={(event) => setHeight(event.target.value)} dir="ltr" required />
              </Field>
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="رسوم التوصيل على" htmlFor={`vanex-paid-by-${orderId}`}>
              <select id={`vanex-paid-by-${orderId}`} value={paidBy} onChange={(event) => setPaidBy(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary">
                <option value="customer">العميل</option>
                <option value="market">المتجر</option>
                <option value="half">مناصفة</option>
              </select>
            </Field>
            <Field label="عمولة التحصيل على" htmlFor={`vanex-commission-by-${orderId}`}>
              <select id={`vanex-commission-by-${orderId}`} value={commissionBy} onChange={(event) => setCommissionBy(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary">
                <option value="customer">العميل</option>
                <option value="market">المتجر</option>
              </select>
            </Field>
            <Field label="رسوم الحجم على" htmlFor={`vanex-extra-size-by-${orderId}`}>
              <select id={`vanex-extra-size-by-${orderId}`} value={extraSizeBy} onChange={(event) => setExtraSizeBy(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary">
                <option value="customer">العميل</option>
                <option value="market">المتجر</option>
              </select>
            </Field>
          </div>

          <Field label="رابط الموقع على الخريطة (اختياري)" htmlFor={`vanex-map-${orderId}`}>
            <Input id={`vanex-map-${orderId}`} type="url" value={mapUrl} onChange={(event) => setMapUrl(event.target.value)} placeholder="https://maps.google.com/..." dir="ltr" />
          </Field>

          <Field label="ملاحظة على ملصق الشحنة (اختياري)" htmlFor={`vanex-sticker-${orderId}`} hint={`${stickerNotes.length}/34 حرفاً`}>
            <Input id={`vanex-sticker-${orderId}`} value={stickerNotes} onChange={(event) => setStickerNotes(event.target.value.slice(0, 34))} maxLength={34} />
          </Field>

          {message && <FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !destination}>
              {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ إنشاء الشحنة…</> : <><PackagePlus size={16} aria-hidden /> إنشاء شحنة Vanex</>}
            </Button>
            <a href="https://clients-beta.vanex.ly/docs" target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-muted hover:bg-surface-2">
              دليل Vanex <ExternalLink size={15} aria-hidden />
            </a>
          </div>
        </form>
      )}

      {!draft && message && <FormMessage tone="danger">{message.text}</FormMessage>}
    </div>
  );
}
