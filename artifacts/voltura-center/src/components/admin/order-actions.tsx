"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Loader2, Truck } from "lucide-react";
import { sendToVanex, updateOrder, type ActionResult } from "@/app/actions/admin";
import { orderStatuses, type OrderStatus } from "@/lib/site";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { Button, buttonClass } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/ui/brand-icons";
import { toast } from "@/components/ui/toaster";

const terminalStatuses: OrderStatus[] = ["rejected", "cancelled", "delivered"];
const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
  pending: ["pending", "confirmed", "rejected", "cancelled"],
  confirmed: ["confirmed", "processing", "cancelled"],
  processing: ["processing", "shipped", "cancelled"],
  shipped: ["shipped", "delivered", "cancelled"],
  rejected: ["rejected"],
  cancelled: ["cancelled"],
  delivered: ["delivered"],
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
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const isTerminal = terminalStatuses.includes(status);

  function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const nextStatus = String(formData.get("status")) as OrderStatus;
    if (!allowedTransitions[status].includes(nextStatus)) {
      setState({ ok: false, message: "انتقال الحالة غير مسموح" });
      return;
    }
    if (nextStatus === "cancelled" && nextStatus !== status) {
      const confirmed = window.confirm("تأكيد نهائي: ستعود الكميات إلى المخزون ولن يمكن إعادة فتح الطلب. هل تتابع؟");
      if (!confirmed) return;
    }
    if (nextStatus === "rejected" && nextStatus !== status) {
      const confirmed = window.confirm("سيُرفض الطلب نهائياً بسبب عدم توفر المنتج. هل تتابع؟");
      if (!confirmed) return;
    }
    if (nextStatus === "delivered" && nextStatus !== status) {
      const confirmed = window.confirm("بعد تأكيد التسليم لن يمكن تغيير حالة الطلب. هل تؤكد التسليم؟");
      if (!confirmed) return;
    }

    startTransition(async () => {
      const result = await updateOrder(state, formData);
      setState(result);
      if (result.ok && result.updatedStatus) {
        const updatedStatus = result.updatedStatus as OrderStatus;
        setStatus(updatedStatus);
        setSelectedStatus(updatedStatus);
      }
    });
  }

  return (
    <form onSubmit={submitStatus} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <input type="hidden" name="id" value={id} />
      <Field label="حالة الطلب" htmlFor={`order-status-${id}`} hint="الرفض والإلغاء والتسليم حالات نهائية">
        <Select
          id={`order-status-${id}`}
          name="status"
          value={selectedStatus}
          onChange={(event) => setSelectedStatus(event.target.value as OrderStatus)}
          disabled={isTerminal || pending}
        >
          {allowedTransitions[status].map((key) => (
            <option key={key} value={key}>{orderStatuses[key].label}</option>
          ))}
        </Select>
      </Field>
      <Field label="رقم تتبع الشحنة (Vanex)" htmlFor={`vanex-tracking-${id}`}>
        <Input
          id={`vanex-tracking-${id}`}
          name="vanexTracking"
          defaultValue={tracking ?? ""}
          dir="ltr"
          className="text-end"
          disabled={isTerminal || pending}
        />
      </Field>
      {status === "rejected" && (
        <p className="text-sm text-danger sm:col-span-2">سبب الرفض المحفوظ: المنتج غير متوفر.</p>
      )}
      {isTerminal && <p className="text-sm text-muted sm:col-span-2">هذه الحالة نهائية؛ لن يمكن تغييرها لاحقاً.</p>}
      {state && (
        <div className="sm:col-span-2">
          <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>
        </div>
      )}
      {state?.ok && state.whatsappUrl && (
        <div className="flex flex-col gap-2 sm:col-span-2">
          <a
            href={state.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("whatsapp", "md", "w-fit")}
          >
            <WhatsAppIcon size={18} /> فتح واتساب وإرسال التحديث
          </a>
          <p className="text-xs text-muted">ستظهر الرسالة جاهزة للمراجعة؛ اضغط إرسال داخل واتساب.</p>
        </div>
      )}
      <Button type="submit" disabled={pending || isTerminal} className="justify-self-start">
        {pending ? <><Loader2 size={16} className="animate-spin" aria-hidden /> جارٍ التحديث…</> : "حفظ الحالة"}
      </Button>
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
      {configured && status !== "processing" && <p className="text-xs text-muted">يُنشأ الإرسال بعد بدء تجهيز الطلب.</p>}
      {message && <p className="text-xs text-muted" role="status">{message}</p>}
      {whatsappUrl && (
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("whatsapp", "md", "w-fit")}>
          <WhatsAppIcon size={18} /> فتح واتساب وإرسال التحديث
        </a>
      )}
    </div>
  );
}
