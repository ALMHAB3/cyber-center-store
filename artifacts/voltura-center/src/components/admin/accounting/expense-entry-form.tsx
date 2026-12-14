"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

type ExpenseType = "operating" | "salary";
type Currency = "LYD" | "USD";

export function ExpenseEntryForm({
  action,
  mode,
  today,
}: {
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  mode: "single" | "template";
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [expenseType, setExpenseType] = useState<ExpenseType>(mode === "single" ? "operating" : "salary");
  const [currency, setCurrency] = useState<Currency>("LYD");
  const formRef = useRef<HTMLFormElement>(null);
  const isTemplate = mode === "template";

  useEffect(() => {
    if (!state?.ok) return;
    formRef.current?.reset();
    setExpenseType(isTemplate ? "salary" : "operating");
    setCurrency("LYD");
  }, [state, isTemplate]);

  function changeType(value: ExpenseType) {
    setExpenseType(value);
    if (value === "salary") setCurrency("LYD");
  }

  return (
    <form ref={formRef} action={formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {isTemplate && (
        <Field label="اسم القالب" htmlFor="expense-template-title">
          <Input id="expense-template-title" name="title" minLength={2} maxLength={160} required />
        </Field>
      )}
      <Field label="نوع المصروف" htmlFor={`expense-${mode}-type`}>
        <Select
          id={`expense-${mode}-type`}
          name="expenseType"
          value={expenseType}
          onChange={(event) => changeType(event.target.value as ExpenseType)}
        >
          <option value="operating">مصروف تشغيلي</option>
          <option value="salary">راتب</option>
        </Select>
      </Field>
      <Field label="التصنيف" htmlFor={`expense-${mode}-category`} hint="مثال: إنترنت، إيجار، راتب المدير">
        <Input id={`expense-${mode}-category`} name="category" minLength={2} maxLength={80} required />
      </Field>
      {!isTemplate && (
        <Field label="البيان" htmlFor="expense-description">
          <Input id="expense-description" name="description" minLength={2} maxLength={240} required />
        </Field>
      )}
      <Field
        label={isTemplate ? "المبلغ الشهري" : "المبلغ"}
        htmlFor={`expense-${mode}-amount`}
        hint={currency === "USD" ? "سيُحوّل إلى الدينار بسعر الصرف الحالي عند الحفظ." : undefined}
      >
        <Input
          id={`expense-${mode}-amount`}
          name="amount"
          type="number"
          min="0.01"
          max="1000000000000"
          step="0.01"
          required
          dir="ltr"
        />
      </Field>
      {expenseType === "salary" ? (
        <Field label="عملة الراتب" htmlFor={`expense-${mode}-salary-currency`}>
          <Input id={`expense-${mode}-salary-currency`} value="دينار ليبي · LYD" readOnly />
          <input type="hidden" name="currency" value="LYD" />
        </Field>
      ) : (
        <Field label="عملة المصروف" htmlFor={`expense-${mode}-currency`}>
          <Select
            id={`expense-${mode}-currency`}
            name="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          >
            <option value="LYD">دينار ليبي · LYD</option>
            <option value="USD">دولار أمريكي · USD</option>
          </Select>
        </Field>
      )}
      {isTemplate ? (
        <>
          <Field label="يوم الاستحقاق من الشهر" htmlFor="expense-template-day">
            <Input id="expense-template-day" name="dayOfMonth" type="number" min="1" max="31" step="1" defaultValue="1" required />
          </Field>
          <Field label="يبدأ من" htmlFor="expense-template-start">
            <Input id="expense-template-start" name="startsOn" type="date" defaultValue={today} required dir="ltr" />
          </Field>
          <Field label="ينتهي في (اختياري)" htmlFor="expense-template-end">
            <Input id="expense-template-end" name="endsOn" type="date" dir="ltr" />
          </Field>
        </>
      ) : (
        <Field label="تاريخ الاستحقاق" htmlFor="expense-incurred-on">
          <Input id="expense-incurred-on" name="incurredOn" type="date" defaultValue={today} required dir="ltr" />
        </Field>
      )}
      {state && (
        <div className="sm:col-span-2">
          <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>
        </div>
      )}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? "جارِ الحفظ…" : isTemplate ? "حفظ القالب" : "حفظ المصروف"}
      </Button>
    </form>
  );
}
