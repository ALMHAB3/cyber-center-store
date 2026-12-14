export type ZakatHijriCalendar = "islamic-umalqura" | "islamic-civil";

export const ZAKAT_HIJRI_CALENDAR: ZakatHijriCalendar = "islamic-umalqura";
export const ZAKAT_HIJRI_CALENDAR_LABEL = "أم القرى";

type HijriParts = { year: number; month: number; day: number };

const partsFormatter = new Intl.DateTimeFormat(
  `en-US-u-ca-${ZAKAT_HIJRI_CALENDAR}-nu-latn`,
  { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" },
);

const displayFormatter = new Intl.DateTimeFormat(
  `ar-LY-u-ca-${ZAKAT_HIJRI_CALENDAR}`,
  { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
);

function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function hijriParts(date: Date): HijriParts {
  const values = Object.fromEntries(
    partsFormatter
      .formatToParts(date)
      .filter((part) => part.type === "year" || part.type === "month" || part.type === "day")
      .map((part) => [part.type, Number(part.value)]),
  );
  return { year: values.year, month: values.month, day: values.day };
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatHijriDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = parseDate(value);
  return date ? displayFormatter.format(date) : "—";
}

/** Returns the Gregorian date of the same Hijri month/day in the next Hijri year. */
export function hijriYearAnniversary(value: string): string {
  const start = parseDate(value);
  if (!start) throw new Error("تاريخ بداية الحول غير صحيح");

  const startParts = hijriParts(start);
  const targetYear = startParts.year + 1;

  // Umm al-Qura years are 354 or 355 days. Search the calendar rather than
  // assuming a fixed duration. If day 30 does not exist next year, the
  // anniversary is the first day after the target month ends.
  for (let offset = 350; offset <= 360; offset += 1) {
    const candidate = new Date(start.getTime() + offset * 86_400_000);
    const candidateParts = hijriParts(candidate);
    if (candidateParts.year !== targetYear || candidateParts.month !== startParts.month) continue;
    if (candidateParts.day === startParts.day) return toDateString(candidate);
    if (startParts.day === 30 && candidateParts.day === 29) {
      return toDateString(new Date(candidate.getTime() + 86_400_000));
    }
  }

  throw new Error("تعذر تحديد الذكرى السنوية الهجرية لهذا التاريخ");
}
