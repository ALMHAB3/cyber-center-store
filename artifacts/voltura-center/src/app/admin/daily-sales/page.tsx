import { AdminPageHeader, Panel, StatCard } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { formatNumber, formatPrice } from "@/lib/format";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/admin-permissions";

export const metadata = { title: "المبيعات اليومية" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export default async function DailySalesPage({ searchParams }: PageProps<"/admin/daily-sales">) {
  const current = await requireAdminPermission("daily_sales", "view");
  const params = await searchParams;
  const requestedDay = typeof params.day === "string" ? params.day : "";
  const day = isDate(requestedDay) ? requestedDay : todayInTripoli();
  const supabase = await getAdminDataClient("daily_sales");
  const [{ data, error }, { data: externalData, error: externalError }] = await Promise.all([
    supabase.rpc("product_manager_daily_sales_with_external", { p_day: day }),
    supabase.rpc("admin_external_sales_report", { p_from: day, p_to: day }),
  ]);
  if (error || externalError) throw new Error("تعذّر تحميل إجماليات المبيعات لهذا اليوم.");

  const totals = data?.[0];
  const external = externalData as { net_sales_lyd?: number; sales_count?: number } | null;
  return (
    <div>
      <AdminPageHeader title="المبيعات اليومية" description="تجمع مبيعات الطلبات المسلّمة من المتجر والمبيعات الخارجية المسجلة في اليوم." />
      <Panel>
        <form action="/admin/daily-sales" className="flex flex-wrap items-end gap-3 p-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="day">
            اليوم
            <input id="day" name="day" type="date" defaultValue={day} className="h-11 rounded-xl border border-border bg-surface px-3 text-sm" dir="ltr" />
          </label>
          <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
            عرض
          </button>
          {hasAdminPermission(current.profile?.admin_permissions, "daily_sales", "export") && (
            <LinkButton href={`/admin/daily-sales/export?day=${day}`} variant="outline">تنزيل CSV</LinkButton>
          )}
        </form>
      </Panel>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="صافي المبيعات" value={formatPrice(Number(totals?.net_sales ?? 0))} hint="المتجر والخارجي بعد خصومات المتجر" />
        <StatCard label="طلبات المتجر المسلّمة" value={formatNumber(Number(totals?.store_orders_count ?? 0))} />
        <StatCard
          label="مبيعات اليوم الخارجية"
          value={formatPrice(Number(external?.net_sales_lyd ?? 0))}
          hint={`${formatNumber(Number(external?.sales_count ?? totals?.external_sales_count ?? 0))} عملية بيع`}
        />
        <StatCard label="القطع المباعة" value={formatNumber(Number(totals?.items_sold ?? 0))} />
      </div>
    </div>
  );
}
