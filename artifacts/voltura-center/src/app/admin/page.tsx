import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { getAdminDataClient } from "@/lib/auth";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { StatusBadge } from "@/components/cart/order-details";

function tripoliDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(d);
}

export default async function AdminHome() {
  const supabase = await getAdminDataClient("dashboard");
  const today = tripoliDate();
  const monthStart = today.slice(0, 8) + "01";
  const [
    { data: todayReport },
    { data: monthReport },
    { data: todayExternalReport },
    { data: monthExternalReport },
    { count: pending },
    { data: lowStock },
    { data: recent },
  ] = await Promise.all([
    supabase.rpc("admin_report", { p_from: today, p_to: today }),
    supabase.rpc("admin_report", { p_from: monthStart, p_to: today }),
    supabase.rpc("admin_external_sales_report", { p_from: today, p_to: today }),
    supabase.rpc("admin_external_sales_report", { p_from: monthStart, p_to: today }),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("products").select("id, name, stock, reorder_threshold").eq("is_low_stock", true).order("stock").limit(8),
    supabase.from("orders").select("id, order_number, customer_name, city_name, total, status, created_at").order("created_at", { ascending: false }).limit(8),
  ]);
  const t = todayReport as Record<string, number> | null;
  const m = monthReport as Record<string, number> | null;
  const todayExternal = todayExternalReport as { sales_count?: number; net_sales_lyd?: number } | null;
  const monthExternal = monthExternalReport as { sales_count?: number; net_sales_lyd?: number; cost_lyd?: number } | null;
  const todayExternalSales = Number(todayExternal?.net_sales_lyd ?? 0);
  const monthExternalSales = Number(monthExternal?.net_sales_lyd ?? 0);
  const monthExternalProfit = monthExternalSales - Number(monthExternal?.cost_lyd ?? 0);

  return (
    <div>
      <AdminPageHeader title="نظرة عامة" description="أرقام اليوم والشهر الحالي، وتُحتسب المبيعات عند تسليم الطلب فقط." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="مبيعات اليوم" value={formatPrice(Number(t?.net_sales ?? 0) + todayExternalSales)} hint={`${formatNumber(t?.orders_count)} طلب متجر · ${formatNumber(todayExternal?.sales_count)} بيع خارجي`} />
        <StatCard label="مبيعات اليوم الخارجية" value={formatPrice(todayExternalSales)} hint={`${formatNumber(todayExternal?.sales_count)} عملية بيع`} />
        <StatCard label="مبيعات الشهر" value={formatPrice(Number(m?.net_sales ?? 0) + monthExternalSales)} hint={`${formatNumber(m?.orders_count)} طلب متجر · ${formatNumber(monthExternal?.sales_count)} بيع خارجي`} />
        <StatCard label="مبيعات الشهر الخارجية" value={formatPrice(monthExternalSales)} hint={`${formatNumber(monthExternal?.sales_count)} عملية بيع`} />
        <StatCard label="ربح الشهر" value={formatPrice(Number(m?.profit ?? 0) + monthExternalProfit)} tone="success" hint="بعد تكلفة المتجر والمبيعات الخارجية" />
        <StatCard label="طلبات بانتظار التأكيد" value={formatNumber(pending)} tone={pending ? "warning" : undefined} hint={<Link href="/admin/orders?status=pending" className="text-primary-strong">عرضها</Link>} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="أحدث الطلبات" actions={<Link href="/admin/orders" className="text-sm font-semibold text-primary-strong">كل الطلبات</Link>}>
          <Table>
            <thead>
              <tr>
                <th>الطلب</th>
                <th>العميل</th>
                <th>الإجمالي</th>
                <th>الحالة</th>
                <th>التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {(recent ?? []).map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`} className="num font-semibold text-primary-strong">
                      {o.order_number}
                    </Link>
                  </td>
                  <td>
                    {o.customer_name}
                    <span className="block text-xs text-muted">{o.city_name}</span>
                  </td>
                  <td className="num font-semibold">{formatPrice(o.total)}</td>
                  <td><StatusBadge status={o.status} /></td>
                  <td className="text-xs text-muted">{formatDateTime(o.created_at)}</td>
                </tr>
              ))}
              {!recent?.length && (
                <tr>
                  <td colSpan={5} className="text-center text-muted">لا توجد طلبات بعد</td>
                </tr>
              )}
            </tbody>
          </Table>
        </Panel>

        <Panel title="تنبيهات إعادة الطلب" actions={<Link href="/admin/products?stock=low" className="text-sm font-semibold text-primary-strong">كل المنتجات</Link>}>
          <ul className="divide-y divide-border">
            {(lowStock ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <Link href={`/admin/products/${p.id}`} className="line-clamp-1 hover:text-primary-strong">
                  {p.name}
                </Link>
                <span className={`num flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold ${p.stock === 0 ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning"}`}>
                  {p.stock === 0 && <AlertTriangle size={12} aria-hidden />}
                  {p.stock === 0 ? `نفد · الحد ${p.reorder_threshold}` : `${p.stock} متبقي · الحد ${p.reorder_threshold}`}
                </span>
              </li>
            ))}
            {!lowStock?.length && <li className="px-4 py-6 text-center text-sm text-muted">لا توجد منتجات وصلت إلى حد إعادة الطلب</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
