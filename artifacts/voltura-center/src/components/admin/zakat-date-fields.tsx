"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui/form";
import { formatDate } from "@/lib/format";
import {
  formatHijriDate,
  hijriYearAnniversary,
  ZAKAT_HIJRI_CALENDAR_LABEL,
} from "@/lib/hijri-calendar";

export function ZakatDateFields({ today }: { today: string }) {
  const [assessmentDate, setAssessmentDate] = useState(today);
  const [haulStartDate, setHaulStartDate] = useState("");
  let haulEndDate = "";

  if (haulStartDate) {
    try {
      haulEndDate = hijriYearAnniversary(haulStartDate);
    } catch {
      haulEndDate = "";
    }
  }

  return (
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      <Field label="تاريخ التقييم الميلادي" htmlFor="zakat-assessment-date">
        <Input
          id="zakat-assessment-date"
          name="assessmentDate"
          type="date"
          value={assessmentDate}
          max={today}
          required
          dir="ltr"
          onChange={(event) => setAssessmentDate(event.target.value)}
        />
        <p className="text-xs text-muted" aria-live="polite">
          المقابل الهجري ({ZAKAT_HIJRI_CALENDAR_LABEL}): {formatHijriDate(assessmentDate)}
        </p>
      </Field>

      <Field label="بداية الحول الميلادية" htmlFor="zakat-haul-start-date">
        <Input
          id="zakat-haul-start-date"
          name="haulStartDate"
          type="date"
          value={haulStartDate}
          max={assessmentDate || today}
          required
          dir="ltr"
          onChange={(event) => setHaulStartDate(event.target.value)}
        />
        <p className="text-xs text-muted" aria-live="polite">
          المقابل الهجري ({ZAKAT_HIJRI_CALENDAR_LABEL}): {formatHijriDate(haulStartDate)}
        </p>
      </Field>

      <div className="rounded-xl border border-border bg-surface-2 p-3 sm:col-span-2" aria-live="polite">
        <p className="text-xs font-medium text-muted">نهاية الحول الهجرية المتوقعة</p>
        <p className="mt-1 text-sm font-semibold">
          {haulEndDate
            ? `${formatDate(haulEndDate)} م · ${formatHijriDate(haulEndDate)}`
            : "أدخل بداية الحول لعرض تاريخ اكتماله"}
        </p>
      </div>
    </div>
  );
}
