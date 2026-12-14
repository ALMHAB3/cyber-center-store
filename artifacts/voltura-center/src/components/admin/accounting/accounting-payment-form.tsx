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
  currency = "LYD",
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  idName: "receiptId" | "expenseId";
  recordId: number | string;
  defaultDate: string;
  remaining: number;
  currency?: "LYD" | "USD";
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const amountName = currency === "USD" ? "amountUsd" : "amountLyd";
  return (
    <form action={formAction} className="flex min-w-52 flex-col gap-2">
      <input type="hidden" name={idName} value={recordId} />
      <Input
        name={amountName}
        type="number"
        min={currency === "USD" ? "0.01" : "1"}
        max={remaining}
        step={currency === "USD" ? "0.01" : "1"}
        defaultValue={remaining}
        required
        dir="ltr"
        aria-label={`مبلغ الدفعة بالد${currency === "USD" ? "ولار" : "ينار"}`}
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
        {pending ? "جارِ التسجيل…" : `تسجيل الدفعة بالد${currency === "USD" ? "ولار" : "ينار"}`}
      </Button>
    </form>
  );
}
