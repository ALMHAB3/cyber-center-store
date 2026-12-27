"use client";

import { useActionState } from "react";
import { markIncomingShipmentArrived } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function ShipmentArrivalForm({
  receiptId,
  today,
}: {
  receiptId: string;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(markIncomingShipmentArrived, null);

  return (
    <form action={formAction} className="flex min-w-52 flex-col gap-2">
      <input type="hidden" name="receiptId" value={receiptId} />
      <Field label="تاريخ الوصول الفعلي" htmlFor={`arrival-date-${receiptId}`}>
        <Input
          id={`arrival-date-${receiptId}`}
          name="receivedOn"
          type="date"
          defaultValue={today}
          required
          dir="ltr"
        />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "جارٍ تحديث المخزون…" : "تأكيد وصول الشحنة"}
      </Button>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
    </form>
  );
}
