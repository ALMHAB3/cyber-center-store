import Link from "next/link";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { formatNumber, formatPrice } from "@/lib/format";
import { paymentMethods, type PaymentMethod } from "@/lib/site";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { cn } from "@/lib/cn";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { saveAnnualGoals } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

export const metadata = { title: "التقارير" };

type Report = {
  orders_count: number;
  rejected_count: number;
  returned_orders_count: number;
  returned_orders_total: number;
  items_sold: number;
  gross_sales: number;
  product_discounts: number;
  coupon_discounts: number;
  net_sales: number;
  delivery_fees: number;
  cost: number;
  profit: number;
  collected: number;
  by_day: { day: string; orders: number; net_sales: number; profit: number }[];
  by_payment: Partial<Record<PaymentMethod, number>>;
  top_products: { name: string; quantity: number; revenue: number; profit: number; discount: number }[];
};

type ExternalSalesReport = {
  sales_count: number;
  items_sold: number;
  net_sales_lyd: number;
  cost_lyd: number;
  by_day: { day: string; sales: number; net_sales_lyd: number; profit_lyd: number }[];
  by_source: { source: "social_page" | "in_person"; sales: number; net_sales_lyd: number }[];
  top_products: { name: string; quantity: number; revenue: number; profit: number; discount: number }[];
};

const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(d);
const formatUsd = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
}).format(value);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isYear = (v: unknown): v is string => typeof v === "string" && /^\d{4}$/.test(v) && Number(v) >= 2000 && Number(v) <= 2200;

function GoalCard({
  label,
  actual,
  target,
  format,
}: {
  label: string;
  actual: number;
  target: number;
  format: (value: number) => string;
}) {
  const hasTarget = target > 0;
  const percentage = hasTarget ? Math.round((actual / target) * 100) : 0;
  const progressWidth = Math.min(100, Math.max(0, percentage));

  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="num mt-2 font-bold">
        {format(actual)}
        <span className="ms-1 text-xs font-normal text-muted">
          من {hasTarget ? format(target) : "هدف غير محدد"}
        </span>
      </p>
      {hasTarget ? (
        <>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label={`إنجاز ${label}`}
            aria-valuenow={progressWidth}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-primary-strong transition-[width]" style={{ width: `${progressWidth}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {Math.max(0, percentage)}% · {actual >= target ? "تم تحقيق الهدف" : `المتبقي ${format(target - actual)}`}
          </p>
        </>
      ) : (
        <p className="mt-2 text-xs text-muted">أدخل هدف السنة أدناه لعرض نسبة الإنجاز.</p>
      )}
    </div>
  );
}

function presets() {
  const now = new Date();
  const today = fmt(now);
  const monthStart = today.slice(0, 8) + "01";
  const lastMonthEnd = new Date(new Date(monthStart).getTime() - 86400000);
  return [
    { label: "اليوم", from: today, to: today },
    { label: "آخر 7 أيام", from: fmt(new Date(now.getTime() - 6 * 86400000)), to: today },
    { label: "هذا الشهر", from: monthStart, to: today },
    { label: "الشهر الماضي", from: fmt(lastMonthEnd).slice(0, 8) + "01", to: fmt(lastMonthEnd) },
    { label: "آخر 12 شهراً", from: fmt(new Date(now.getTime() - 364 * 86400000)), to: today },
  ];
}

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const current = await requireAdminPermission("reports", "view");
  const sp = await searchParams;
  const ranges = presets();
  const from = isDate(sp.from) ? sp.from : ranges[2].from;
  const to = isDate(sp.to) ? sp.to : ranges[2].to;
  const today = fmt(new Date());
  const currentYear = Number(today.slice(0, 4));
  const goalYear = isYear(sp.goalYear) ? Number(sp.goalYear) : currentYear;
  const goalYearEnd = goalYear === currentYear ? today : `${goalYear}-12-31`;

  const supabase = await getAdminDataClient("reports");
  const [
    { data, error: reportError },
    { data: annualData, error: annualReportError },
    { data: goal, error: goalsError },
    { data: settings },
    { data: externalData, error: externalReportError },
    { data: externalAnnualData, error: externalAnnualReportError },
  ] = await Promise.all([
    supabase.rpc("admin_report", { p_from: from, p_to: to }),
    supabase.rpc("admin_report", { p_from: `${goalYear}-01-01`, p_to: goalYearEnd }),
    supabase.from("annual_goals").select("year, revenue_target, profit_target, orders_target").eq("year", goalYear).maybeSingle(),
    supabase.from("store_settings").select("usd_to_lyd").eq("id", 1).maybeSingle(),
    supabase.rpc("admin_external_sales_report", { p_from: from, p_to: to }),
    supabase.rpc("admin_external_sales_report", { p_from: `${goalYear}-01-01`, p_to: goalYearEnd }),
  ]);

  if (reportError || externalReportError || !data || !externalData) {
    return (
      <div>
        <AdminPageHeader title="تقرير المبيعات والأرباح" />
        <Panel title="تعذر تحميل التقرير">
          <p className="p-4 text-sm text-danger" role="alert">
            {reportError?.message ?? externalReportError?.message ?? "لم تصل بيانات التقرير. أعد تحميل الصفحة."}
          </p>
        </Panel>
      </div>
    );
  }

  const r = data as unknown as Report;
  const annual = annualData as unknown as Report | null;
  const external = externalData as unknown as ExternalSalesReport;
  const externalAnnual = externalAnnualData as unknown as ExternalSalesReport | null;
  const annualGoal = goal;
  const annualGoalError = annualReportError ?? externalAnnualReportError ?? goalsError;
  const currentRate = Number(settings?.usd_to_lyd ?? 0);
  const combinedNetSales = r.net_sales + Number(external.net_sales_lyd ?? 0);
  const combinedProfit = r.profit + Number(external.net_sales_lyd ?? 0) - Number(external.cost_lyd ?? 0);
  const combinedItems = r.items_sold + Number(external.items_sold ?? 0);
  const combinedDaily = new Map(r.by_day.map((day) => [day.day, { ...day }]));
  for (const day of external.by_day ?? []) {
    const current = combinedDaily.get(day.day);
    combinedDaily.set(day.day, {
      day: day.day,
      orders: current?.orders ?? 0,
      net_sales: (current?.net_sales ?? 0) + day.net_sales_lyd,
      profit: (current?.profit ?? 0) + day.profit_lyd,
    });
  }
  const combinedByDay = [...combinedDaily.values()].sort((a, b) => a.day.localeCompare(b.day));
  const combinedProducts = new Map<string, Report["top_products"][number]>();
  for (const product of [...r.top_products, ...(external.top_products ?? [])]) {
    const current = combinedProducts.get(product.name);
    combinedProducts.set(product.name, {
      name: product.name,
      quantity: (current?.quantity ?? 0) + product.quantity,
      revenue: (current?.revenue ?? 0) + product.revenue,
      profit: (current?.profit ?? 0) + product.profit,
      discount: (current?.discount ?? 0) + product.discount,
    });
  }
  const topProducts = [...combinedProducts.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 10);
  const maxDay = Math.max(1, ...combinedByDay.map((d) => d.net_sales));
  const margin = combinedNetSales ? Math.round((combinedProfit / combinedNetSales) * 100) : 0;
  const annualNetSales = Number(annual?.net_sales ?? 0) + Number(externalAnnual?.net_sales_lyd ?? 0);
  const annualProfit = Number(annual?.profit ?? 0) + Number(externalAnnual?.net_sales_lyd ?? 0) - Number(externalAnnual?.cost_lyd ?? 0);

  return (
    <div>
      <AdminPageHeader
        title="تقرير المبيعات والأرباح"
        description="يجمع المبيعات المسلّمة من المتجر مع البيع الخارجي دون تكرار، ويعرض عدد طلبات المتجر منفصلاً."
        actions={<Link href="/admin/reports/profitability" className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">ربحية كل طلب وصنف</Link>}
      />

      <div className="mb-6 flex flex-wrap items-end gap-2">
        {ranges.map((p) => (
          <Link
            key={p.label}
            href={`/admin/reports?from=${p.from}&to=${p.to}&goalYear=${goalYear}`}
            className={cn("rounded-xl px-3 py-2 text-sm font-medium", p.from === from && p.to === to ? "bg-ink text-primary" : "bg-surface hover:bg-surface-2")}
          >
            {p.label}
          </Link>
        ))}
        <form action="/admin/reports" className="ms-auto flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted">
            من
            <input type="date" name="from" defaultValue={from} className="h-9 rounded-xl border border-border bg-surface px-2 text-sm text-foreground" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            إلى
            <input type="date" name="to" defaultValue={to} className="h-9 rounded-xl border border-border bg-surface px-2 text-sm text-foreground" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            سنة الأهداف
            <input type="number" name="goalYear" min={2000} max={2200} defaultValue={goalYear} className="h-9 w-28 rounded-xl border border-border bg-surface px-2 text-sm text-foreground" />
          </label>
          <button type="submit" className="h-9 rounded-xl bg-ink px-4 text-sm font-semibold text-primary">عرض</button>
        </form>
      </div>

      {hasAdminPermission(current.profile?.admin_permissions, "reports", "export") && <Panel title="تنزيل التقرير بصيغة CSV" className="mb-6">
        <form action="/admin/reports/export" method="get" className="flex flex-wrap items-end gap-3 p-4">
          <Field label="من تاريخ" htmlFor="report-export-from">
            <Input id="report-export-from" name="from" type="date" defaultValue={from} required dir="ltr" />
          </Field>
          <Field label="إلى تاريخ" htmlFor="report-export-to">
            <Input id="report-export-to" name="to" type="date" defaultValue={to} required dir="ltr" />
          </Field>
          <Button type="submit">تنزيل التقرير</Button>
          <p className="w-full text-xs text-muted">يشمل مبيعات المتجر والخارج، البيع حسب المصدر، الأداء اليومي، طرق الدفع، والمنتجات الأكثر مبيعاً.</p>
        </form>
      </Panel>}

      <Panel title={`الأهداف السنوية · ${goalYear}`} className="mb-6">
        {annualGoalError || !annual ? (
          <p className="p-4 text-sm text-danger" role="alert">
            {annualGoalError?.message ?? "تعذر تحميل بيانات السنة."}
          </p>
        ) : (
          <div className="p-4">
            <p className="mb-4 text-sm text-muted">
              الأداء الفعلي من بداية السنة حتى {goalYearEnd}. يجمع صافي المبيعات والأرباح من المتجر والبيع الخارجي.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <GoalCard
                label="صافي المبيعات · المتجر والخارجي"
                actual={annualNetSales}
                target={Number(annualGoal?.revenue_target ?? 0)}
                format={formatPrice}
              />
              <GoalCard
                label="صافي الأرباح · د.ل"
                actual={annualProfit}
                target={Number(annualGoal?.profit_target ?? 0)}
                format={formatPrice}
              />
              <GoalCard
                label="عدد الطلبات"
                actual={annual.orders_count}
                target={Number(annualGoal?.orders_target ?? 0)}
                format={formatNumber}
              />
            </div>
            {hasAdminPermission(current.profile?.admin_permissions, "reports", "edit") && <div className="mt-5 border-t border-border pt-5">
              <h3 className="mb-3 text-sm font-semibold">تحديد أهداف السنة · القيم المالية بالدينار الليبي</h3>
              <EntityForm action={saveAnnualGoals} submitLabel="حفظ الأهداف">
                <input type="hidden" name="year" value={goalYear} />
                <TextField prefix="annual-goals" name="revenueTarget" label="هدف صافي المبيعات" type="number" step="1" defaultValue={annualGoal?.revenue_target ?? 0} ltr />
                <TextField prefix="annual-goals" name="profitTarget" label="هدف صافي الأرباح" type="number" step="1" defaultValue={annualGoal?.profit_target ?? 0} ltr />
                <TextField prefix="annual-goals" name="ordersTarget" label="هدف عدد الطلبات" type="number" step="1" defaultValue={annualGoal?.orders_target ?? 0} ltr />
              </EntityForm>
            </div>}
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="صافي المبيعات · المتجر والخارجي" value={formatPrice(combinedNetSales)} hint={`${formatNumber(r.orders_count)} طلب متجر · ${formatNumber(external.sales_count)} بيع خارجي · ${formatNumber(combinedItems)} قطعة`} />
        <StatCard
          label="صافي الربح · USD"
          value={currentRate > 0 ? formatUsd(combinedProfit / currentRate) : "—"}
          tone={combinedProfit >= 0 ? "success" : "danger"}
          hint={`${formatPrice(combinedProfit)} · بسعر الصرف الحالي ${currentRate || "غير مضبوط"} د.ل لكل دولار · هامش ${margin}%`}
        />
        <StatCard label="تكلفة المنتجات المباعة" value={formatPrice(r.cost + Number(external.cost_lyd ?? 0))} />
        <StatCard label="متوسط قيمة الطلب" value={formatPrice(r.orders_count ? Math.round(r.net_sales / r.orders_count) : 0)} />
        <StatCard label="المبيعات الخارجية" value={formatPrice(external.net_sales_lyd)} hint={`${formatNumber(external.sales_count)} عملية · ${formatNumber(external.items_sold)} قطعة`} />
        <StatCard label="المبيعات قبل الخصومات" value={formatPrice(r.gross_sales)} />
        <StatCard label="خصومات المنتجات" value={formatPrice(r.product_discounts)} tone="warning" hint="الفرق بين السعر الأصلي وسعر البيع المقرّب" />
        <StatCard label="خصومات الكوبونات" value={formatPrice(r.coupon_discounts)} tone="warning" />
        <StatCard label="طلبات مرفوضة" value={formatNumber(r.rejected_count)} hint="مستبعدة من المبيعات" />
        <StatCard label="الطلبيات الراجعة" value={formatNumber(r.returned_orders_count)} hint={`قيمة الطلبات: ${formatPrice(r.returned_orders_total)} · غير محسوبة كمبيعات`} />
      </div>

      <Panel title="المبيعات الخارجية حسب المصدر" className="mt-6">
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          {(external.by_source ?? []).map((source) => (
            <div key={source.source} className="rounded-xl border border-border bg-surface-2/50 p-4">
              <p className="text-sm font-medium">{source.source === "social_page" ? "صفحات التواصل الاجتماعي" : "بيع حضوري"}</p>
              <p className="num mt-2 text-lg font-bold">{formatPrice(source.net_sales_lyd)}</p>
              <p className="mt-1 text-xs text-muted">{formatNumber(source.sales)} عملية</p>
            </div>
          ))}
          {!external.by_source?.length && <p className="text-sm text-muted">لا توجد مبيعات خارجية في هذه الفترة.</p>}
        </div>
      </Panel>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="المبيعات حسب اليوم">
          <Table>
            <thead>
              <tr>
                <th>اليوم</th>
                <th>طلبات المتجر</th>
                <th className="w-2/5">صافي المبيعات · المتجر والخارجي</th>
                <th>الربح</th>
              </tr>
            </thead>
            <tbody>
              {combinedByDay.map((d) => (
                <tr key={d.day}>
                  <td className="num">{d.day}</td>
                  <td className="num">{d.orders}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 rounded-full bg-primary-strong" style={{ width: `${(d.net_sales / maxDay) * 100}%`, minWidth: 4 }} aria-hidden />
                      <span className="num shrink-0 text-xs font-semibold">{formatPrice(d.net_sales)}</span>
                    </div>
                  </td>
                  <td className={cn("num font-semibold", d.profit >= 0 ? "text-success" : "text-danger")}>{formatPrice(d.profit)}</td>
                </tr>
              ))}
              {!combinedByDay.length && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted">لا توجد مبيعات في هذه الفترة</td>
                </tr>
              )}
            </tbody>
          </Table>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="طرق الدفع">
            <ul className="divide-y divide-border">
              {(Object.keys(paymentMethods) as PaymentMethod[]).map((k) => (
                <li key={k} className="flex justify-between px-4 py-2.5 text-sm">
                  <span>{paymentMethods[k].short}</span>
                  <span className="num font-semibold">{r.by_payment[k] ?? 0} طلب</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <Panel title="الأكثر مبيعاً في الفترة" className="mt-6">
        <Table>
          <thead>
            <tr>
              <th>المنتج</th>
              <th>الكمية</th>
              <th>الإيراد</th>
              <th>الخصم الممنوح</th>
              <th>الربح</th>
            </tr>
          </thead>
          <tbody>
            {topProducts.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td className="num">{p.quantity}</td>
                <td className="num">{formatPrice(p.revenue)}</td>
                <td className="num text-warning">{formatPrice(p.discount)}</td>
                <td className="num font-semibold text-success">{formatPrice(p.profit)}</td>
              </tr>
            ))}
            {!topProducts.length && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted">لا توجد مبيعات في هذه الفترة</td>
              </tr>
            )}
          </tbody>
        </Table>
      </Panel>
    </div>
  );
}
