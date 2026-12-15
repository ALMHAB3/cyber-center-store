"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { formatDate, formatPrice } from "@/lib/format";

function lastDayOfMonth(month: string) {
  if (!month) return "";
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
}

function SalaryTemplateForm({
  template,
  action,
}: {
  template: {
    id: number;
    title: string;
    amount_original: number;
    starts_on: string;
    ends_on: string | null;
    is_active: boolean;
  };
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [endsMonth, setEndsMonth] = useState(template.ends_on?.slice(0, 7) ?? "");

  return (
    <form action={formAction} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
      <input type="hidden" name="templateId" value={template.id} />
      <div className="sm:col-span-2">
        <p className="font-semibold">{template.title}</p>
        <p className="mt-1 text-xs text-muted">
          يبدأ {formatDate(template.starts_on)} · {formatPrice(Number(template.amount_original))} شهرياً
        </p>
      </div>
      <Field label="المبلغ الشهري · د.ل" htmlFor={`salary-template-amount-${template.id}`}>
        <Input
          id={`salary-template-amount-${template.id}`}
          name="amount"
          type="number"
          min="0.01"
          max="1000000000000"
          step="0.01"
          defaultValue={template.amount_original}
          required
          dir="ltr"
        />
      </Field>
      <Field label="آخر شهر اختياري" htmlFor={`salary-template-ends-${template.id}`}>
        <Input
          id={`salary-template-ends-${template.id}`}
          type="month"
          value={endsMonth}
          onChange={(event) => setEndsMonth(event.target.value)}
          dir="ltr"
        />
        <input type="hidden" name="endsOn" value={lastDayOfMonth(endsMonth)} />
      </Field>
      <Field label="حالة الجدول" htmlFor={`salary-template-active-${template.id}`}>
        <Select id={`salary-template-active-${template.id}`} name="isActive" defaultValue={String(template.is_active)}>
          <option value="true">نشط</option>
          <option value="false">متوقف</option>
        </Select>
      </Field>
      <div className="flex items-end">
        <Button type="submit" disabled={pending} variant="outline">
          {pending ? "جارِ الحفظ…" : "حفظ التغييرات"}
        </Button>
      </div>
      <p className="text-xs leading-5 text-muted sm:col-span-2">
        تغييرات الجدول تؤثر على الاستحقاقات التي لم تُنشأ بعد فقط، ولا تعدّل الرواتب السابقة.
      </p>
      {state && (
        <div className="sm:col-span-2">
          <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>
        </div>
      )}
    </form>
  );
}

export function SalaryTemplateManager({
  templates,
  action,
}: {
  templates: {
    id: number;
    title: string;
    amount_original: number;
    starts_on: string;
    ends_on: string | null;
    is_active: boolean;
  }[];
  action: (state: ActionResult | null, fd: FormData) => Promise<ActionResult>;
}) {
  return (
    <div className="border-t border-border px-4 py-3">
      <h3 className="mb-3 text-sm font-semibold">تعديل أو إيقاف جداول الرواتب</h3>
      <div className="flex flex-col gap-3">
        {templates.map((template) => (
          <SalaryTemplateForm key={template.id} template={template} action={action} />
        ))}
      </div>
    </div>
  );
}
