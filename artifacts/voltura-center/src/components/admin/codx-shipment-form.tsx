"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, PackagePlus } from "lucide-react";
import { createCodxShipment, getCodxShipmentDraft } from "@/app/actions/codx";
import type { CodxLocationOption } from "@/lib/codx-api";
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
  notes: string;
  paymentIsPrepaid: boolean;
};

export function CodxShipmentForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [options, setOptions] = useState<CodxLocationOption[]>([]);
  const [destination, setDestination] = useState("");
  const [recipientNumber, setRecipientNumber] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [deliveryOn, setDeliveryOn] = useState("customer");
  const [transferOn, setTransferOn] = useState("market");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function loadDraft() {
    setMessage(null);
    startTransition(async () => {
      const result = await getCodxShipmentDraft(orderId);
      if (!result.ok) {
        setMessage({ ok: false, text: result.message });
        return;
      }
      setOptions(result.options);
      setDraft(result.draft);
      setRecipientNumber(result.draft.recipientNumber);
      setProductPrice(String(result.draft.productPrice));
      setDestination("");
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setMessage(null);
    const formData = new FormData();
    formData.set("destination", destination);
    formData.set("recipientNumber", recipientNumber);
    formData.set("productPrice", productPrice);
    formData.set("deliveryOn", deliveryOn);
    formData.set("transferOn", transferOn);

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
            أرسل بيانات هذا الطلب إلى Codx يدوياً بعد تجهيز المنتج. سيُحفظ رقم الشحنة في خانة التتبع العامة.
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
            <p><span className="text-muted">محتويات الشحنة:</span> {draft.description} · إجمالي القطع {draft.quantity}</p>
          </div>

          {draft.paymentIsPrepaid && (
            <p className="rounded-xl bg-success/10 p-3 text-sm text-success">
              الطلب مدفوع مسبقاً؛ مبلغ التحصيل الافتراضي صفر.
            </p>
          )}

          <Field label="رقم هاتف المستلم" htmlFor={`codx-phone-${orderId}`}>
            <Input
              id={`codx-phone-${orderId}`}
              value={recipientNumber}
              onChange={(event) => setRecipientNumber(event.target.value.replace(/\D/g, "").slice(0, 10))}
              inputMode="numeric"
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
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}{option.price !== null ? ` · ${option.price} د.ل توصيل` : ""}
                </option>
              ))}
            </select>
          </Field>

          <Field label="المبلغ الذي يحصّله Codx من العميل بالدينار" htmlFor={`codx-price-${orderId}`} hint="للطلب النقدي يبدأ بالمبلغ المحاسبي بالدينار بعد خصم رسوم التوصيل، ويمكنك مراجعته قبل الإرسال.">
            <Input
              id={`codx-price-${orderId}`}
              type="number"
              min="0"
              step="0.01"
              value={productPrice}
              onChange={(event) => setProductPrice(event.target.value)}
              dir="ltr"
              readOnly={draft.paymentIsPrepaid}
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="رسوم التوصيل على" htmlFor={`codx-delivery-on-${orderId}`}>
              <select
                id={`codx-delivery-on-${orderId}`}
                value={deliveryOn}
                onChange={(event) => setDeliveryOn(event.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
              >
                <option value="customer">العميل</option>
                <option value="market">المتجر</option>
                <option value="shipping_prepaid">مدفوعة مسبقاً</option>
              </select>
            </Field>
            <Field label="رسوم التحويل على" htmlFor={`codx-transfer-on-${orderId}`}>
              <select
                id={`codx-transfer-on-${orderId}`}
                value={transferOn}
                onChange={(event) => setTransferOn(event.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
              >
                <option value="customer">العميل</option>
                <option value="market">المتجر</option>
                <option value="prepaid">مدفوعة مسبقاً</option>
              </select>
            </Field>
          </div>

          {message && <FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !destination}>
              {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ إنشاء الشحنة…</> : <><PackagePlus size={16} aria-hidden /> مراجعة وإرسال إلى Codx</>}
            </Button>
            <a
              href="https://app.codx.ly/api-guide"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-muted hover:bg-surface-2"
            >
              دليل Codx <ExternalLink size={15} aria-hidden />
            </a>
          </div>
        </form>
      )}

      {!draft && message && <FormMessage tone="danger">{message.text}</FormMessage>}
    </div>
  );
}
