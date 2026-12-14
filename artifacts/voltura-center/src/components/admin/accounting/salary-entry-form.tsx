"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

function firstOfNextMonth(today: string) {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
}

function lastDayOfMonth(month: string) {
  if (!month) return "";
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
}

export function SalaryEntryForm({
  action,
  mode,
  today,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  mode: "single" | "template";
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [startsMonth, setStartsMonth] = useState(() => firstOfNextMonth(today));
  const [endsMonth, setEndsMonth] = useState("");
  const isTemplate = mode === "template";

  return (
    <form action={formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {isTemplate ? (
        <Field label="اسم الراتب المتكرر" htmlFor="salary-template-title">
          <Input id="salary-template-title" name="title" defaultValue="راتب المدير" minLength={2} maxLength={160} required />
        </Field>
      ) : (
        <Field label="بيان الراتب" htmlFor="salary-description">
          <Input id="salary-description" name="description" defaultValue="راتب الإدارة" minLength={2} maxLength={240} required />
        </Field>
      )}
      <Field
        label={isTemplate ? "المبلغ الشهري · د.ل" : "المبلغ · د.ل"}
        htmlFor={`salary-${mode}-amount`}
        hint="تُسجل الرواتب بالدينار الليبي فقط."
      >
        <Input
          id={`salary-${mode}-amount`}
          name="amount"
          type="number"
          min="0.01"
          max="1000000000000"
          step="0.01"
          required
          dir="ltr"
        />
      </Field>
      {isTemplate ? (
        <>
          <Field label="يبدأ من الشهر" htmlFor="salary-template-start-month">
            <Input
              id="salary-template-start-month"
              type="month"
              value={startsMonth}
              onChange={(event) => setStartsMonth(event.target.value)}
              required
              dir="ltr"
            />
            <input type="hidden" name="startsOn" value={startsMonth ? `${startsMonth}-01` : ""} />
          </Field>
          <Field label="آخر شهر اختياري" htmlFor="salary-template-end-month">
            <Input
              id="salary-template-end-month"
              type="month"
              value={endsMonth}
              onChange={(event) => setEndsMonth(event.target.value)}
              dir="ltr"
            />
            <input type="hidden" name="endsOn" value={lastDayOfMonth(endsMonth)} />
          </Field>
          <p className="sm:col-span-2 text-xs leading-5 text-muted">
            يُسجّل استحقاق الراتب تلقائياً في اليوم الأول من كل شهر، ولا يُسجّل كدفعة حتى تسجل الدفع.
          </p>
        </>
      ) : (
        <Field label="تاريخ الاستحقاق" htmlFor="salary-incurred-on">
          <Input id="salary-incurred-on" name="incurredOn" type="date" defaultValue={today} required dir="ltr" />
        </Field>
      )}
      {state && (
        <div className="sm:col-span-2">
          <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>
        </div>
      )}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? "جارِ الحفظ…" : isTemplate ? "حفظ جدول الراتب" : "تسجيل الراتب"}
      </Button>
    </form>
  );
}
