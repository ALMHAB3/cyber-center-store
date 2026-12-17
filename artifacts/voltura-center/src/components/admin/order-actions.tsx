"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Truck } from "lucide-react";
import { confirmOrderPaymentReceived, sendToVanex, updateOrder, type ActionResult } from "@/app/actions/admin";
import { orderStatuses, type OrderStatus } from "@/lib/site";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Button, buttonClass } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/ui/brand-icons";
import { toast } from "@/components/ui/toaster";

type StatusAction = { status: OrderStatus; label: string; variant: "primary" | "danger" };
const terminalStatuses: OrderStatus[] = ["rejected", "delivered", "not_delivered"];
const nextActions: Record<OrderStatus, StatusAction[]> = {
  pending: [
    { status: "confirmed", label: "تم التأكيد", variant: "primary" },
    { status: "rejected", label: "تم الرفض", variant: "danger" },
  ],
  confirmed: [{ status: "processing", label: "تم التجهيز", variant: "primary" }],
  processing: [{ status: "shipped", label: "جاري التوصيل", variant: "primary" }],
  shipped: [
    { status: "delivered", label: "تم التسليم", variant: "primary" },
    { status: "not_delivered", label: "لم يتم التسليم", variant: "danger" },
  ],
  rejected: [],
  delivered: [],
  not_delivered: [],
};

export function OrderStatusForm({
  id,
  status: initialStatus,
  tracking,
}: {
  id: string;
  status: OrderStatus;
  tracking: string | null;
}) {
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState(initialStatus);
  const isTerminal = terminalStatuses.includes(status);

  function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const saveTracking = submitter?.name === "action" && submitter.value === "save_tracking";
    const nextStatus = saveTracking ? status : submitter?.value as OrderStatus | undefined;
    if (!nextStatus || (saveTracking
      ? isTerminal || !["processing", "shipped"].includes(status)
      : !nextActions[status].some((action) => action.status === nextStatus))) {
      setState({ ok: false, message: "انتقال الحالة غير مسموح" });
      return;
    }
    const confirmations: Partial<Record<OrderStatus, string>> = {
      rejected: "سيُرفض الطلب نهائياً بسبب عدم توفر المنتج وتعود كمياته للمخزون. هل تتابع؟",
      delivered: "بعد تأكيد التسليم تصبح حالة الطلب نهائية. هل تؤكد التسليم؟",
      not_delivered: "ستصبح حالة الطلب نهائية وستعود كمياته إلى المخزون. هل تؤكد تعذر التسليم؟",
    };
    const confirmation = confirmations[nextStatus];
    if (confirmation && !window.confirm(confirmation)) return;
    const formData = new FormData(event.currentTarget);
    formData.set("status", nextStatus);

    startTransition(async () => {
      const result = await updateOrder(state, formData);
      setState(result);
      if (result.ok && result.updatedStatus) {
        setStatus(result.updatedStatus as OrderStatus);
      }
    });
  }

  const actions = nextActions[status];

  return (
    <form onSubmit={submitStatus} className="grid grid-cols-1 gap-4">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm">
        الحالة الحالية: <span className="font-semibold">{orderStatuses[status].label}</span>
      </p>
      {(status === "processing" || status === "shipped") && (
        <>
          <Field label="رقم تتبع الشحنة (Vanex)" htmlFor={`vanex-tracking-${id}`}>
            <Input
              key={tracking ?? "empty"}
              id={`vanex-tracking-${id}`}
              name="vanexTracking"
              defaultValue={tracking ?? ""}
              dir="ltr"
              className="text-end"
              disabled={isTerminal || pending}
            />
          </Field>
          <Button type="submit" name="action" value="save_tracking" variant="outline" disabled={pending} className="justify-self-start">
            حفظ رقم التتبع
          </Button>
        </>
      )}
      {status === "rejected" && (
        <p className="text-sm text-danger sm:col-span-2">سبب الرفض المحفوظ: المنتج المطلوب غير متوفر حالياً.</p>
      )}
      {isTerminal && <p className="text-sm text-muted">هذه حالة نهائية؛ لن يمكن تغييرها لاحقاً.</p>}
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      {state?.ok && state.whatsappUrl && !isTerminal && (
        <div className="flex flex-col gap-2">
          <a
            href={state.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("whatsapp", "md", "w-fit")}
          >
            <WhatsAppIcon size={18} /> فتح رسالة واتساب الجاهزة
          </a>
          <p className="text-xs text-muted">ستفتح الرسالة للمراجعة؛ أرسلها يدوياً من واتساب.</p>
        </div>
      )}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action.status}
              type="submit"
              name="status"
              value={action.status}
              variant={action.variant}
              disabled={pending}
            >
              {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ التحديث…</> : action.label}
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}

export function VanexButton({ id, configured, status }: { id: string; configured: boolean; status: OrderStatus }) {
  const [pending, start] = useTransition();
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        disabled={!configured || pending || status !== "processing"}
        onClick={() =>
          start(async () => {
            const result = await sendToVanex(id);
            setMessage(result.message);
            setWhatsappUrl(result.ok ? result.whatsappUrl ?? "" : "");
            toast(result.message, result.ok ? "success" : "danger");
          })
        }
      >
        <Truck size={16} aria-hidden /> إنشاء شحنة في Vanex
      </Button>
      {!configured && <p className="text-xs text-muted">يتفعّل بعد إضافة مفتاح Vanex في إعدادات الخادم.</p>}
      {configured && status !== "processing" && <p className="text-xs text-muted">يتاح إنشاء الشحنة بعد تأكيد تجهيز الطلب.</p>}
      {message && <p className="text-xs text-muted" role="status">{message}</p>}
      {whatsappUrl && (
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("whatsapp", "md", "w-fit")}>
          <WhatsAppIcon size={18} /> فتح واتساب وإرسال التحديث
        </a>
      )}
    </div>
  );
}

export function OrderPaymentForm({ id, method }: { id: string; method: "onepay" | "lypay" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const methodName = method === "onepay" ? "ون باي" : "لي باي";

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs leading-5 text-muted">
        بعد التحقق من وصول تحويل {methodName}، أكّده لإضافته إلى مصرف شمال أفريقيا. هذا الإجراء لا يغيّر حالة الطلب أو احتساب المبيعات. سجّل أي مبلغ مُعاد للزبون كصرف من الخزينة.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`هل تحققت من وصول تحويل ${methodName} إلى مصرف شمال أفريقيا؟ سيُسجل مرة واحدة فقط.`)) return;
          start(async () => {
            const result = await confirmOrderPaymentReceived(id);
            toast(result.message, result.ok ? "success" : "danger");
            if (result.ok) router.refresh();
          });
        }}
      >
        {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ تسجيل القبض…</> : `تأكيد استلام ${methodName}`}
      </Button>
    </div>
  );
}
