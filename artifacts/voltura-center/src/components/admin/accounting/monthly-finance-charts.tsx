type MonthPoint = {
  label: string;
  salesUsd: number;
  costUsd: number;
  expensesUsd: number;
  profitUsd: number;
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

function GroupedBars({ months }: { months: MonthPoint[] }) {
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const maxValue = Math.max(1, ...months.flatMap((month) => [month.salesUsd, month.costUsd, month.expensesUsd]));
  const series = [
    { key: "salesUsd" as const, label: "المبيعات", color: "#61A9BD" },
    { key: "costUsd" as const, label: "تكلفة البضاعة", color: "#1F74AD" },
    { key: "expensesUsd" as const, label: "المصروفات", color: "#E98E2E" },
  ];
  const groupWidth = plotWidth / Math.max(1, months.length);
  const barWidth = Math.min(24, groupWidth * 0.2);
  const barGap = Math.min(5, groupWidth * 0.04);
  const groupBarsWidth = series.length * barWidth + (series.length - 1) * barGap;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label="مقارنة المبيعات وتكلفة البضاعة والمصروفات بالدولار خلال الأشهر الستة الأخيرة">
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

function ProfitBars({ months }: { months: MonthPoint[] }) {
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const maxAbs = Math.max(1, ...months.map((month) => Math.abs(month.profitUsd)));
  const halfHeight = plotHeight / 2 - 6;
  const groupWidth = plotWidth / Math.max(1, months.length);
  const barWidth = Math.min(42, groupWidth * 0.45);
  const zeroY = PADDING.top + plotHeight / 2;
  const ticks = [
    { ratio: 1, value: maxAbs },
    { ratio: 0.5, value: maxAbs / 2 },
    { ratio: 0, value: 0 },
    { ratio: -0.5, value: -maxAbs / 2 },
    { ratio: -1, value: -maxAbs },
  ];

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label="صافي الربح أو الخسارة بالدولار خلال الأشهر الستة الأخيرة">
      {ticks.map((tick) => {
        const y = zeroY - tick.ratio * halfHeight;
        return (
          <g key={tick.ratio}>
            <line
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={y}
              y2={y}
              stroke={tick.ratio === 0 ? "#8798A1" : "#D7E2E7"}
              strokeWidth={tick.ratio === 0 ? "1.5" : "1"}
            />
            <text x={PADDING.left - 10} y={y + 4} textAnchor="end" className="fill-muted" fontSize="11">
              {compactUsd.format(tick.value)}
            </text>
          </g>
        );
      })}
      {months.map((month, index) => {
        const value = month.profitUsd;
        const barHeight = (Math.abs(value) / maxAbs) * halfHeight;
        const x = PADDING.left + groupWidth * (index + 0.5) - barWidth / 2;
        const y = value >= 0 ? zeroY - barHeight : zeroY;
        return (
          <g key={month.label}>
            <rect x={x} y={y} width={barWidth} height={Math.max(value === 0 ? 0 : 2, barHeight)} rx="3" fill={value >= 0 ? "#44986D" : "#D8524F"}>
              <title>{`${month.label} · صافي الربح: ${fullUsd.format(value)}`}</title>
            </rect>
            <text x={x + barWidth / 2} y={HEIGHT - 12} textAnchor="middle" className="fill-muted" fontSize="12">{month.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function MonthlyFinanceCharts({ months, currentRate }: { months: MonthPoint[]; currentRate: number }) {
  const legend = [
    { label: "المبيعات", color: "#61A9BD" },
    { label: "تكلفة البضاعة", color: "#1F74AD" },
    { label: "المصروفات", color: "#E98E2E" },
  ];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-bold">المبيعات والتكلفة والمصروفات</h2>
        <p className="mt-1 text-xs text-muted">بالدولار الأمريكي، محسوبة بسعر الصرف الحالي.</p>
        <GroupedBars months={months} />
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
            <caption>القيم الشهرية بالدولار</caption>
            <thead><tr><th>الشهر</th><th>المبيعات</th><th>تكلفة البضاعة</th><th>المصروفات</th></tr></thead>
            <tbody>{months.map((month) => <tr key={month.label}><th>{month.label}</th><td>{fullUsd.format(month.salesUsd)}</td><td>{fullUsd.format(month.costUsd)}</td><td>{fullUsd.format(month.expensesUsd)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-bold">صافي الربح الشهري بالدولار</h2>
        <p className="mt-1 text-xs text-muted">الأعمدة فوق الصفر ربح، وتحت الصفر خسارة.</p>
        <ProfitBars months={months} />
        <p className="mt-2 text-xs text-muted">سعر الصرف الحالي: 1 USD = {currentRate} د.ل. قد تتغير أرباح الفترات السابقة عند تحديثه.</p>
        <div className="sr-only">
          <table>
            <caption>صافي الربح أو الخسارة حسب الشهر بالدولار</caption>
            <thead><tr><th>الشهر</th><th>صافي الربح</th></tr></thead>
            <tbody>{months.map((month) => <tr key={month.label}><th>{month.label}</th><td>{fullUsd.format(month.profitUsd)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
