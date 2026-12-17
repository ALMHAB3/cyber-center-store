"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { paymentMethods, type PaymentMethod } from "@/lib/site";
import type { Currency } from "@/lib/currency";
import { Button } from "@/components/ui/button";

export function PaymentInstructions({
  method,
  showAccount = true,
  currency = "LYD",
}: {
  method: PaymentMethod;
  showAccount?: boolean;
  currency?: Currency;
}) {
  const details = paymentMethods[method];
  const account = showAccount && "account" in details ? details.account : undefined;
  const [copiedNumber, setCopiedNumber] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);

  async function copyAccountNumber() {
    if (!account) return;
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(account.number);
      setCopiedNumber(account.number);
    } catch {
      setCopiedNumber("");
      setCopyFailed(true);
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-surface-2 px-3.5 py-3 text-sm leading-6">
      <p className="text-muted">
        {method === "cash"
          ? `يُدفع ${currency === "USD" ? "بالدولار" : "بالدينار الليبي"} نقداً عند الاستلام.`
          : details.instructions}
      </p>
      {account && (
        <div className="mt-3 rounded-lg border border-border bg-surface p-3">
          <dl className="grid gap-2">
            {account.bank && (
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted">المصرف</dt>
                <dd className="font-semibold">{account.bank}</dd>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">{account.label}</dt>
              <dd className="num font-bold" dir="ltr"><bdi>{account.number}</bdi></dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">اسم صاحب الحساب</dt>
              <dd className="font-semibold">{account.holder}</dd>
            </div>
          </dl>
          <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => void copyAccountNumber()}>
            {copiedNumber === account.number ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
            {copiedNumber === account.number ? "تم نسخ الرقم" : "نسخ رقم الحساب"}
          </Button>
          {copyFailed && <p className="mt-2 text-xs text-danger" role="alert">تعذر النسخ؛ يمكنك تحديد الرقم ونسخه يدوياً.</p>}
        </div>
      )}
    </div>
  );
}
