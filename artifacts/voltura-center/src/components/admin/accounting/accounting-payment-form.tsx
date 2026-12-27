"use client";

import { useMemo, useState } from "react";
import { useActionState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/form";

type PaymentCategory = {
  value: "goods" | "shipping";
  label: string;
  remainingUsd: number;
  remainingLyd: number;
  disabled?: boolean;
};

export function AccountingPaymentForm({
  action,
  idName,
  recordId,
  defaultDate,
  remainingUsd,
  remainingLyd,
  accounts,
  paymentCategories,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  idName: "receiptId" | "expenseId";
  recordId: number | string;
  defaultDate: string;
  remainingUsd: number;
  remainingLyd: number;
  accounts: { id: string; name: string; currency: "LYD" | "USD" }[];
  paymentCategories?: PaymentCategory[];
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [currency, setCurrency] = useState<"USD" | "LYD">("USD");
  const firstCategory = paymentCategories?.find((category) => !category.disabled) ?? paymentCategories?.[0];
  const [paymentType, setPaymentType] = useState<"goods" | "shipping">(firstCategory?.value ?? "goods");
  const selectedCategory = paymentCategories?.find((category) => category.value === paymentType);
  const effectiveRemainingUsd = selectedCategory?.remainingUsd ?? remainingUsd;
  const effectiveRemainingLyd = selectedCategory?.remainingLyd ?? remainingLyd;
  const canRecordPayment = !paymentCategories
    || paymentCategories.some((category) => !category.disabled && (category.remainingLyd > 0 || category.remainingUsd > 0));
  const [amount, setAmount] = useState(effectiveRemainingUsd.toFixed(2));
  const compatibleAccounts = useMemo(() => accounts.filter((account) => account.currency === currency), [accounts, currency]);
  const [accountIds, setAccountIds] = useState<Record<"USD" | "LYD", string>>({ USD: "", LYD: "" });
  const selectedAccount = compatibleAccounts.some((account) => account.id === accountIds[currency])
    ? accountIds[currency]
    : compatibleAccounts[0]?.id ?? "";
  const remaining = currency === "USD" ? effectiveRemainingUsd : effectiveRemainingLyd;

  return (
    <form action={formAction} className="flex min-w-52 flex-col gap-2">
      <input type="hidden" name={idName} value={recordId} />
      {paymentCategories && (
        <Select
          name="paymentType"
          value={paymentType}
          onChange={(event) => {
            const nextType = event.target.value as "goods" | "shipping";
            setPaymentType(nextType);
            const nextCategory = paymentCategories.find((category) => category.value === nextType);
            setAmount(currency === "USD"
              ? (nextCategory?.remainingUsd ?? 0).toFixed(2)
              : String(Math.floor(nextCategory?.remainingLyd ?? 0)));
          }}
          aria-label="نوع دفعة المورد"
        >
          {paymentCategories.map((category) => (
            <option key={category.value} value={category.value} disabled={category.disabled}>
              {category.label}
            </option>
          ))}
        </Select>
      )}
      <Select
        name="currency"
        value={currency}
        onChange={(event) => {
          const nextCurrency = event.target.value as "USD" | "LYD";
          setCurrency(nextCurrency);
          setAmount(nextCurrency === "USD" ? effectiveRemainingUsd.toFixed(2) : String(Math.floor(effectiveRemainingLyd)));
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
        disabled={!canRecordPayment}
      />
      <Input name="paidOn" type="date" defaultValue={defaultDate} required dir="ltr" aria-label="تاريخ الدفع" disabled={!canRecordPayment} />
      <Select
        name="accountId"
        value={selectedAccount}
        onChange={(event) => setAccountIds((current) => ({ ...current, [currency]: event.target.value }))}
        required
        aria-label="حساب دفع المورد"
        disabled={!canRecordPayment}
      >
        {compatibleAccounts.map((account) => (
          <option key={account.id} value={account.id}>{account.name}</option>
        ))}
      </Select>
      {!canRecordPayment && (
        <p className="text-xs leading-5 text-muted">
          {paymentCategories?.some((category) => category.value === "shipping" && category.disabled)
            ? "لا توجد دفعة بضاعة مستحقة حالياً؛ يُتاح سداد الشحن والتخليص بعد تأكيد وصول الشحنة."
            : "لا يوجد رصيد مستحق ضمن فئات الدفع المتاحة."}
        </p>
      )}
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" size="sm" disabled={pending || !canRecordPayment}>
        {pending ? "جارِ التسجيل…" : `تسجيل الدفعة بـ${currency === "USD" ? "الدولار" : "الدينار"}`}
      </Button>
    </form>
  );
}
