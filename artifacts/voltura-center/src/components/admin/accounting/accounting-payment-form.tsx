"use client";

import { useMemo, useState } from "react";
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
  accounts,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  idName: "receiptId" | "expenseId";
  recordId: number | string;
  defaultDate: string;
  remainingUsd: number;
  remainingLyd: number;
  accounts: { id: string; name: string; currency: "LYD" | "USD" }[];
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [currency, setCurrency] = useState<"USD" | "LYD">("USD");
  const [amount, setAmount] = useState(remainingUsd.toFixed(2));
  const compatibleAccounts = useMemo(() => accounts.filter((account) => account.currency === currency), [accounts, currency]);
  const [accountIds, setAccountIds] = useState<Record<"USD" | "LYD", string>>({ USD: "", LYD: "" });
  const selectedAccount = compatibleAccounts.some((account) => account.id === accountIds[currency])
    ? accountIds[currency]
    : compatibleAccounts[0]?.id ?? "";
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
        name="accountId"
        value={selectedAccount}
        onChange={(event) => setAccountIds((current) => ({ ...current, [currency]: event.target.value }))}
        required
        aria-label="حساب دفع المورد"
      >
        {compatibleAccounts.map((account) => (
          <option key={account.id} value={account.id}>{account.name}</option>
        ))}
      </Select>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "جارِ التسجيل…" : `تسجيل الدفعة بـ${currency === "USD" ? "الدولار" : "الدينار"}`}
      </Button>
    </form>
  );
}
