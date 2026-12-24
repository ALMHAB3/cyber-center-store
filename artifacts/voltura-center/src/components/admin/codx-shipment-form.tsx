"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, PackagePlus } from "lucide-react";
import { createCodxShipment, getCodxShipmentDraft } from "@/app/actions/codx";
import type { CodxCityOption } from "@/lib/codx-api";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

type Draft = {
  orderNumber: string;
  customerName: string;
  recipientNumber: string;
  address: string;
  description: string;
  quantity: number;
  productPrice: number;
  currency: "LYD" | "USD";
  usdCash: boolean;
  prepaid: boolean;
  notes: string;
};

export function CodxShipmentForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cities, setCities] = useState<CodxCityOption[]>([]);
  const [destination, setDestination] = useState("");
  const [recipientNumber, setRecipientNumber] = useState("");
  const [deliveryOn, setDeliveryOn] = useState("customer");
  const [transferOn, setTransferOn] = useState("market");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function loadDraft() {
    setMessage(null);
    startTransition(async () => {
      const result = await getCodxShipmentDraft(orderId);
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setCities(result.cities);
      setDraft(result.draft);
      setRecipientNumber(result.draft.recipientNumber);
      setNotes(result.draft.notes);
      setTransferOn(result.draft.prepaid ? "prepaid" : "market");
      setDestination("");
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    if (!window.confirm(`سيُنشئ هذا الإجراء شحنة حقيقية لدى Codx للطلب ${draft.orderNumber}. راجع الوجهة والمبلغ والملاحظات قبل المتابعة.`)) return;
    setMessage(null);
    const formData = new FormData();
    formData.set("destination", destination);
    formData.set("recipientNumber", recipientNumber);
    formData.set("deliveryOn", deliveryOn);
    formData.set("transferOn", transferOn);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await createCodxShipment(orderId, formData);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok || result.parcelId || result.uncertain) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {!draft ? (
        <>
          <p className="text-sm leading-6 text-muted">
            أنشئ الشحنة يدوياً بعد تجهيز الطلب. يُحفظ رقم Codx في خانة التتبع العامة، ولا تتغير حالة الطلب تلقائياً.
          </p>
          <Button type="button" variant="outline" onClick={loadDraft} disabled={pending} className="w-fit">
            {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ تحميل المدن…</> : <><PackagePlus size={16} aria-hidden /> إعداد شحنة Codx</>}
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
              الطلب مدفوع مسبقاً؛ لن يطلب Codx قيمة المنتجات عند التسليم.
            </p>
          )}

          <Field label="هاتف المستلم" htmlFor={`codx-phone-${orderId}`}>
            <Input
              id={`codx-phone-${orderId}`}
              value={recipientNumber}
              onChange={(event) => setRecipientNumber(event.target.value.slice(0, 24))}
              inputMode="tel"
              dir="ltr"
              required
            />
          </Field>

          <Field label="مدينة أو منطقة Codx" htmlFor={`codx-destination-${orderId}`}>
            <select
              id={`codx-destination-${orderId}`}
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              required
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
            >
              <option value="">اختر المدينة أو المنطقة</option>
              {cities.map((city) => (
                <option key={city.key} value={city.key}>
                  {city.label}{city.price !== null ? ` · ${city.price} د.ل` : ""}
                </option>
              ))}
            </select>
          </Field>

          <div className="rounded-xl border border-border p-3">
            {draft.usdCash ? (
              <>
                <p className="text-sm font-semibold">مبلغ البضائع المطلوب بالدولار</p>
                <p className="mt-1 text-lg font-bold" dir="ltr">{draft.productPrice.toFixed(2)} USD</p>
                <p className="mt-2 text-sm font-semibold text-warning">ستُضاف تلقائياً ملاحظة: تخليص دولار</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">مبلغ البضائع المطلوب بالدينار</p>
                <p className="mt-1 text-lg font-bold">{draft.prepaid ? "0.00" : draft.productPrice.toFixed(2)} د.ل</p>
              </>
            )}
            <p className="mt-1 text-xs leading-5 text-muted">المبلغ محسوب على الخادم من الطلب المحفوظ، ولا يمكن تغييره من هذا النموذج.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="التوصيل على" htmlFor={`codx-delivery-${orderId}`}>
              <select id={`codx-delivery-${orderId}`} value={deliveryOn} onChange={(event) => setDeliveryOn(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary">
                <option value="customer">الزبون</option>
                <option value="market">المتجر</option>
                <option value="shipping_prepaid">مدفوع مسبقاً</option>
              </select>
            </Field>
            <Field label="التحويل على" htmlFor={`codx-transfer-${orderId}`}>
              <select id={`codx-transfer-${orderId}`} value={transferOn} onChange={(event) => setTransferOn(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary">
                <option value="customer">الزبون</option>
                <option value="market">المتجر</option>
                <option value="prepaid">مدفوع مسبقاً</option>
              </select>
            </Field>
          </div>

          <Field label="ملاحظات Codx" htmlFor={`codx-notes-${orderId}`} hint={draft.usdCash ? "سيضمن النظام وجود عبارة «تخليص دولار» حتى لو عُدّلت الملاحظات." : undefined}>
            <textarea
              id={`codx-notes-${orderId}`}
              value={notes}
              onChange={(event) => setNotes(event.target.value.slice(0, 500))}
              maxLength={500}
              rows={3}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </Field>

          {message && <FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !destination}>
              {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ إنشاء الشحنة…</> : <><PackagePlus size={16} aria-hidden /> إنشاء شحنة Codx</>}
            </Button>
            <a href="https://app.codx.ly/api-guide" target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-muted hover:bg-surface-2">
              دليل Codx <ExternalLink size={15} aria-hidden />
            </a>
          </div>
        </form>
      )}

      {!draft && message && <FormMessage tone="danger">{message.text}</FormMessage>}
    </div>
  );
}
