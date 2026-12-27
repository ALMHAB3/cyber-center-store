type MonthlyFlow = {
  label: string;
  salesUsd: number;
  externalIncomeUsd: number;
  paidOutUsd: number;
};

const WIDTH = 720;
const HEIGHT = 280;
const PADDING = { top: 20, right: 18, bottom: 42, left: 76 };
const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const fullUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function MonthlyFlowChart({ months }: { months: MonthlyFlow[] }) {
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const maxValue = Math.max(
    1,
    ...months.flatMap((month) => [month.salesUsd, month.externalIncomeUsd, month.paidOutUsd]),
  );
  const series = [
    { key: "salesUsd" as const, label: "المبيعات المسلّمة", color: "#61A9BD" },
    { key: "externalIncomeUsd" as const, label: "مدخول خارجي", color: "#44986D" },
    { key: "paidOutUsd" as const, label: "مدفوعات خارجة", color: "#D8524F" },
  ];
  const groupWidth = plotWidth / Math.max(1, months.length);
  const barWidth = Math.min(24, groupWidth * 0.2);
  const barGap = Math.min(5, groupWidth * 0.04);
  const groupBarsWidth = series.length * barWidth + (series.length - 1) * barGap;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full"
      role="img"
      aria-label="تدفق المبيعات والمدخولات الخارجية والمدفوعات الخارجة بالدولار خلال ستة أشهر"
    >
      {Array.from({ length: 5 }, (_, index) => {
        const ratio = index / 4;
        const y = PADDING.top + plotHeight * (1 - ratio);
        return (
          <g key={index}>
            <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={y} y2={y} stroke="#D7E2E7" strokeWidth="1" />
            <text x={PADDING.left - 10} y={y + 4} textAnchor="end" className="fill-muted" fontSize="11">
              {compactUsd.format(maxValue * ratio)}
            </text>
          </g>
        );
      })}
      {months.map((month, monthIndex) => {
        const center = PADDING.left + groupWidth * (monthIndex + 0.5);
        const startX = center - groupBarsWidth / 2;
        return (
          <g key={month.label}>
            {series.map((item, seriesIndex) => {
              const value = month[item.key];
              const height = Math.max(value > 0 ? 2 : 0, (value / maxValue) * plotHeight);
              const x = startX + seriesIndex * (barWidth + barGap);
              const y = PADDING.top + plotHeight - height;
              return (
                <rect key={item.key} x={x} y={y} width={barWidth} height={height} rx="3" fill={item.color}>
                  <title>{`${month.label} · ${item.label}: ${fullUsd.format(value)}`}</title>
                </rect>
              );
            })}
            <text x={center} y={HEIGHT - 12} textAnchor="middle" className="fill-muted" fontSize="12">{month.label}</text>
          </g>
        );
      })}
      <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={PADDING.top + plotHeight} y2={PADDING.top + plotHeight} stroke="#8798A1" strokeWidth="1" />
    </svg>
  );
}

function InventoryValueChart({ costUsd, retailUsd }: { costUsd: number; retailUsd: number }) {
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const maxValue = Math.max(1, costUsd, retailUsd);
  const series = [
    { label: "قيمة المخزون بالتكلفة", value: costUsd, color: "#1F74AD" },
    { label: "قيمة المخزون بسعر البيع", value: retailUsd, color: "#61A9BD" },
  ];
  const groupWidth = plotWidth;
  const barWidth = Math.min(100, groupWidth * 0.22);
  const gap = Math.min(24, groupWidth * 0.06);
  const startX = PADDING.left + (plotWidth - (barWidth * 2 + gap)) / 2;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full"
      role="img"
      aria-label="مقارنة قيمة المخزون الحالي بالدولار بسعر التكلفة وسعر البيع"
    >
      {Array.from({ length: 5 }, (_, index) => {
        const ratio = index / 4;
        const y = PADDING.top + plotHeight * (1 - ratio);
        return (
          <g key={index}>
            <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={y} y2={y} stroke="#D7E2E7" strokeWidth="1" />
            <text x={PADDING.left - 10} y={y + 4} textAnchor="end" className="fill-muted" fontSize="11">
              {compactUsd.format(maxValue * ratio)}
            </text>
          </g>
        );
      })}
      {series.map((item, index) => {
        const height = Math.max(item.value > 0 ? 2 : 0, (item.value / maxValue) * plotHeight);
        const x = startX + index * (barWidth + gap);
        const y = PADDING.top + plotHeight - height;
        return (
          <g key={item.label}>
            <rect x={x} y={y} width={barWidth} height={height} rx="4" fill={item.color}>
              <title>{`${item.label}: ${fullUsd.format(item.value)}`}</title>
            </rect>
            <text x={x + barWidth / 2} y={HEIGHT - 12} textAnchor="middle" className="fill-muted" fontSize="12">{index === 0 ? "التكلفة" : "سعر البيع"}</text>
          </g>
        );
      })}
      <line x1={PADDING.left} x2={WIDTH - PADDING.right} y1={PADDING.top + plotHeight} y2={PADDING.top + plotHeight} stroke="#8798A1" strokeWidth="1" />
    </svg>
  );
}

export function TreasuryCharts({
  months,
  inventoryCostUsd,
  inventoryRetailUsd,
  currentRate,
}: {
  months: MonthlyFlow[];
  inventoryCostUsd: number;
  inventoryRetailUsd: number;
  currentRate: number;
}) {
  const legend = [
    { label: "المبيعات المسلّمة", color: "#61A9BD" },
    { label: "مدخول خارجي", color: "#44986D" },
    { label: "مدفوعات خارجة", color: "#D8524F" },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-bold">تدفق الأموال الشهري</h2>
        <p className="mt-1 text-xs text-muted">المبيعات المسلّمة والمدخول الخارجي مقابل المدفوعات خلال آخر ستة أشهر.</p>
        <MonthlyFlowChart months={months} />
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
          {legend.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
        <div className="sr-only">
          <table>
            <caption>التدفقات الشهرية بالدولار</caption>
            <thead><tr><th>الشهر</th><th>المبيعات المسلّمة</th><th>المدخول الخارجي</th><th>المدفوعات الخارجة</th></tr></thead>
            <tbody>{months.map((month) => <tr key={month.label}><th>{month.label}</th><td>{fullUsd.format(month.salesUsd)}</td><td>{fullUsd.format(month.externalIncomeUsd)}</td><td>{fullUsd.format(month.paidOutUsd)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-bold">قيمة المخزون الحالية</h2>
        <p className="mt-1 text-xs text-muted">مقارنة تكلفة البضائع المتاحة بقيمتها الحالية عند البيع.</p>
        <InventoryValueChart costUsd={inventoryCostUsd} retailUsd={inventoryRetailUsd} />
        <p className="mt-2 text-xs text-muted">بسعر الصرف الحالي: 1 USD = {currentRate} د.ل. قيمة البيع تقديرية وليست ربحًا محققًا.</p>
        <div className="sr-only">
          <table>
            <caption>قيمة المخزون الحالية بالدولار</caption>
            <thead><tr><th>طريقة التقييم</th><th>القيمة</th></tr></thead>
            <tbody>
              <tr><th>التكلفة</th><td>{fullUsd.format(inventoryCostUsd)}</td></tr>
              <tr><th>سعر البيع</th><td>{fullUsd.format(inventoryRetailUsd)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
