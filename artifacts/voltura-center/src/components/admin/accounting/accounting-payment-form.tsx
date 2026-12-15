"use client";

import { useState } from "react";
import { useActionState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/form";

export function AccountingPaymentForm({
  action,
  idName,
  recordId,
  defaultDate,
  remainingUsd,
  remainingLyd,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  idName: "receiptId" | "expenseId";
  recordId: number | string;
  defaultDate: string;
  remainingUsd: number;
  remainingLyd: number;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [currency, setCurrency] = useState<"USD" | "LYD">("USD");
  const [amount, setAmount] = useState(remainingUsd.toFixed(2));
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank_transfer">("cash");
  const remaining = currency === "USD" ? remainingUsd : remainingLyd;

  return (
    <form action={formAction} className="flex min-w-52 flex-col gap-2">
      <input type="hidden" name={idName} value={recordId} />
      <Select
        name="currency"
        value={currency}
        onChange={(event) => {
          const nextCurrency = event.target.value as "USD" | "LYD";
          setCurrency(nextCurrency);
          setAmount(nextCurrency === "USD" ? remainingUsd.toFixed(2) : String(Math.floor(remainingLyd)));
        }}
        aria-label="عملة الدفعة"
      >
        <option value="USD">دولار أمريكي · USD</option>
        <option value="LYD">دينار ليبي · LYD</option>
      </Select>
      <Input
        name="amount"
        type="number"
        min={currency === "USD" ? "0.01" : "1"}
        max={remaining}
        step={currency === "USD" ? "0.01" : "1"}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        required
        dir="ltr"
        aria-label={`مبلغ الدفعة بـ${currency === "USD" ? "الدولار" : "الدينار"}`}
      />
      <Input name="paidOn" type="date" defaultValue={defaultDate} required dir="ltr" aria-label="تاريخ الدفع" />
      <Select
        name="paymentMethod"
        value={paymentMethod}
        onChange={(event) => setPaymentMethod(event.target.value as "cash" | "bank_transfer")}
        aria-label="طريقة الدفع"
      >
        <option value="cash">نقداً</option>
        <option value="bank_transfer">تحويل مصرفي</option>
      </Select>
      {paymentMethod === "bank_transfer" && (
        <Select name="bankName" defaultValue="" required aria-label="المصرف المستلم">
          <option value="" disabled>اختر المصرف</option>
          <option value="مصرف شمال أفريقيا">مصرف شمال أفريقيا</option>
          <option value="مصرف التجاري الوطني">مصرف التجاري الوطني</option>
        </Select>
      )}
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "جارِ التسجيل…" : `تسجيل الدفعة بـ${currency === "USD" ? "الدولار" : "الدينار"}`}
      </Button>
    </form>
  );
}
