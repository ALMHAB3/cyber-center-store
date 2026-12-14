"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/form";

export function AccountingPaymentForm({
  action,
  idName,
  recordId,
  defaultDate,
  remaining,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  idName: "receiptId" | "expenseId";
  recordId: number | string;
  defaultDate: string;
  remaining: number;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex min-w-52 flex-col gap-2">
      <input type="hidden" name={idName} value={recordId} />
      <Input
        name="amountLyd"
        type="number"
        min="1"
        max={remaining}
        step="1"
        defaultValue={remaining}
        required
        dir="ltr"
        aria-label="مبلغ الدفعة بالدينار"
      />
      <Input name="paidOn" type="date" defaultValue={defaultDate} required dir="ltr" aria-label="تاريخ الدفع" />
      <Select name="paymentMethod" defaultValue="cash" aria-label="طريقة الدفع">
        <option value="cash">نقداً</option>
        <option value="bank_transfer">تحويل مصرفي</option>
        <option value="onepay">OnePay</option>
        <option value="lypay">LYPay</option>
      </Select>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "جارِ التسجيل…" : "تسجيل الدفعة"}
      </Button>
    </form>
  );
}
