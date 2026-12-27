import Link from "next/link";
import { getAdminDataClient } from "@/lib/auth";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { Pagination } from "@/components/listing/pagination";

export const metadata = { title: "ربحية الطلبات والمنتجات" };

const PAGE_SIZE = 20;

type StoreOrder = {
  id: string;
  order_number: string;
  updated_at: string;
  subtotal: number;
  product_discount: number;
  coupon_discount: number;
  delivery_fee: number;
};

type StoreItem = {
  id: number;
  order_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_sale_price: number;
  line_total: number;
};

type ExternalSale = {
  id: string;
  sale_date: string;
  source: string;
  source_name: string | null;
  currency: string;
  exchange_rate_lyd: number;
  total_lyd: number;
};

type ExternalSaleItem = {
  id: number;
  sale_id: string;
  product_name: string;
  variant_name: string | null;
  quantity: number;
  line_total: number;
  cost_total_lyd: number;
};

type ProfitItem = {
  name: string;
  quantity: number;
  revenue: number;
  discount: number;
  cost: number;
  profit: number;
};

type ProfitRow = {
  id: string;
  date: string;
  source: string;
  reference: string;
  revenue: number;
  discount: number;
  cost: number;
  deliveryFee: number;
  profit: number;
  items: ProfitItem[];
};

function dateIsValid(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function defaultRange() {
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(now);
  return { from: `${today.slice(0, 8)}01`, to: today };
}

function tripoliStart(day: string) {
  return new Date(`${day}T00:00:00+02:00`).toISOString();
}

function tripoliEndExclusive(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  const nextDay = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  return tripoliStart(nextDay);
}

function allocateCouponDiscount(items: StoreItem[], couponDiscount: number) {
  const basis = items.reduce((sum, item) => sum + Number(item.line_total), 0);
  let remaining = Math.max(0, couponDiscount);
  return items.map((item, index) => {
    const share = index === items.length - 1
      ? remaining
      : basis > 0
        ? Math.min(remaining, Math.round(couponDiscount * Number(item.line_total) / basis))
        : 0;
    remaining -= share;
    return share;
  });
}

export default async function ProfitabilityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const fallback = defaultRange();
  const fromParam = Array.isArray(params.from) ? params.from[0] : params.from;
  const toParam = Array.isArray(params.to) ? params.to[0] : params.to;
  const requestedFrom = dateIsValid(fromParam) ? fromParam : fallback.from;
  const requestedTo = dateIsValid(toParam) ? toParam : fallback.to;
  const from = requestedFrom <= requestedTo ? requestedFrom : fallback.from;
  const to = requestedFrom <= requestedTo ? requestedTo : fallback.to;
  const requestedPage = Math.max(1, Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1);
  const page = Math.min(requestedPage, 250);
  const fetchLimit = page * PAGE_SIZE;
  const supabase = await getAdminDataClient("reports", "view");

  const [
    { data: orders, count: orderCount, error: ordersError },
    { data: sales, count: salesCount, error: salesError },
    { data: reportData, error: reportError },
    { data: externalReportData, error: externalReportError },
    { data: accountingData, error: accountingError },
  ] = await Promise.all([
    supabase.from("orders")
      .select("id,order_number,updated_at,subtotal,product_discount,coupon_discount,delivery_fee", { count: "exact" })
      .eq("status", "delivered")
      .gte("updated_at", tripoliStart(from))
      .lt("updated_at", tripoliEndExclusive(to))
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(0, fetchLimit - 1),
    supabase.from("manual_sales")
      .select("id,sale_date,source,source_name,currency,exchange_rate_lyd,total_lyd", { count: "exact" })
      .gte("sale_date", from)
      .lte("sale_date", to)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(0, fetchLimit - 1),
    supabase.rpc("admin_report", { p_from: from, p_to: to }),
    supabase.rpc("admin_external_sales_report", { p_from: from, p_to: to }),
    supabase.rpc("admin_accounting_report", { p_from: from, p_to: to }),
  ]);
  if (ordersError || salesError || reportError || externalReportError || accountingError) {
    throw new Error("تعذّر تحميل تقرير الأرباح. أعد تحميل الصفحة أو غيّر الفترة.");
  }

  const orderIds = (orders ?? []).map((order) => order.id);
  const saleIds = (sales ?? []).map((sale) => sale.id);
  const [
    { data: orderCosts, error: orderCostsError },
    { data: storeItems, error: itemsError },
    { data: externalItems, error: externalItemsError },
  ] = await Promise.all([
    orderIds.length
      ? supabase.from("order_costs").select("order_id,cost_total").in("order_id", orderIds)
      : Promise.resolve({ data: [], error: null }),
    orderIds.length
      ? supabase.from("order_items").select("id,order_id,product_name,quantity,unit_price,unit_sale_price,line_total").in("order_id", orderIds).order("id")
      : Promise.resolve({ data: [], error: null }),
    saleIds.length
      ? supabase.from("manual_sale_items").select("id,sale_id,product_name,variant_name,quantity,line_total,cost_total_lyd").in("sale_id", saleIds).order("id")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (orderCostsError || itemsError || externalItemsError) {
    throw new Error("تعذّر تحميل تفاصيل تكلفة الطلبات.");
  }

  const itemIds = (storeItems ?? []).map((item) => item.id);
  const { data: itemCosts, error: itemCostsError } = itemIds.length
    ? await supabase.from("order_item_costs").select("order_item_id,unit_cost").in("order_item_id", itemIds)
    : { data: [], error: null };
  if (itemCostsError) throw new Error("تعذّر تحميل تكاليف أصناف الطلبات.");

  const orderCostById = new Map((orderCosts ?? []).map((cost) => [cost.order_id, Number(cost.cost_total)]));
  const itemCostById = new Map((itemCosts ?? []).map((cost) => [cost.order_item_id, Number(cost.unit_cost)]));
  const itemsByOrder = new Map<string, StoreItem[]>();
  for (const item of (storeItems ?? []) as StoreItem[]) {
    const group = itemsByOrder.get(item.order_id) ?? [];
    group.push(item);
    itemsByOrder.set(item.order_id, group);
  }
  const externalItemsBySale = new Map<string, ExternalSaleItem[]>();
  for (const item of externalItems ?? []) {
    const group = externalItemsBySale.get(item.sale_id) ?? [];
    group.push(item);
    externalItemsBySale.set(item.sale_id, group);
  }

  const storeRows: ProfitRow[] = ((orders ?? []) as StoreOrder[]).map((order) => {
    const items = itemsByOrder.get(order.id) ?? [];
    const shares = allocateCouponDiscount(items, Number(order.coupon_discount));
    const profitItems = items.map((item, index) => {
      const baseRevenue = Number(item.line_total);
      const productDiscount = Math.max(0, Number(item.unit_price - item.unit_sale_price) * Number(item.quantity));
      const couponShare = shares[index] ?? 0;
      const revenue = baseRevenue - couponShare;
      const cost = (itemCostById.get(item.id) ?? 0) * Number(item.quantity);
      return {
        name: item.product_name,
        quantity: Number(item.quantity),
        revenue,
        discount: productDiscount + couponShare,
        cost,
        profit: revenue - cost,
      };
    });
    const revenue = Number(order.subtotal) - Number(order.product_discount) - Number(order.coupon_discount);
    const cost = orderCostById.get(order.id) ?? profitItems.reduce((sum, item) => sum + item.cost, 0);
    return {
      id: `store:${order.id}`,
      date: order.updated_at,
      source: "طلب متجر",
      reference: order.order_number,
      revenue,
      discount: Number(order.product_discount) + Number(order.coupon_discount),
      cost,
      deliveryFee: Number(order.delivery_fee),
      profit: revenue - cost,
      items: profitItems,
    };
  });

  const externalRows: ProfitRow[] = ((sales ?? []) as ExternalSale[]).map((sale) => {
    const sourceItems = externalItemsBySale.get(sale.id) ?? [];
    const items: ProfitItem[] = sourceItems.map((item) => {
      const revenue = sale.currency === "USD"
        ? Math.round(Number(item.line_total) * Number(sale.exchange_rate_lyd))
        : Math.round(Number(item.line_total));
      const cost = Number(item.cost_total_lyd);
      return {
        name: `${item.product_name}${item.variant_name ? ` — ${item.variant_name}` : ""}`,
        quantity: Number(item.quantity),
        revenue,
        discount: 0,
        cost,
        profit: revenue - cost,
      };
    });
    const calculatedRevenue = items.reduce((sum, item) => sum + item.revenue, 0);
    if (items.length) {
      const roundingAdjustment = Number(sale.total_lyd) - calculatedRevenue;
      items[items.length - 1]!.revenue += roundingAdjustment;
      items[items.length - 1]!.profit += roundingAdjustment;
    }
    const cost = items.reduce((sum, item) => sum + item.cost, 0);
    const source = sale.source === "social_page" ? "بيع عبر صفحة" : "بيع حضوري";
    return {
      id: `external:${sale.id}`,
      date: sale.sale_date,
      source,
      reference: sale.source_name || "بيع خارجي",
      revenue: Number(sale.total_lyd),
      discount: 0,
      cost,
      deliveryFee: 0,
      profit: Number(sale.total_lyd) - cost,
      items,
    };
  });

  const rows = [...storeRows, ...externalRows]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const combinedProfit = Number((reportData as { profit?: number } | null)?.profit ?? 0)
    + Number((externalReportData as { net_sales_lyd?: number; cost_lyd?: number } | null)?.net_sales_lyd ?? 0)
    - Number((externalReportData as { cost_lyd?: number } | null)?.cost_lyd ?? 0);
  const expensesTotal = Number((accountingData as { expenses?: number } | null)?.expenses ?? 0);
  const netAfterExpenses = combinedProfit - expensesTotal;
  const report = reportData as { rejected_count?: number; returned_orders_count?: number; returned_orders_total?: number; delivery_fees?: number; cost?: number } | null;
  const externalReport = externalReportData as { cost_lyd?: number } | null;
  const totalCount = (orderCount ?? 0) + (salesCount ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div>
      <AdminPageHeader
        title="ربحية الطلبات والمنتجات"
        description="الأرباح محسوبة من المبيعات المسلّمة وتكلفة البضاعة المسجلة؛ رسوم التوصيل والمرتجعات ظاهرة منفصلة."
        actions={<Link href="/admin/reports" className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">التقرير العام</Link>}
      />

      <form action="/admin/reports/profitability" className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <label className="grid gap-1 text-xs text-muted">من تاريخ<input type="date" name="from" defaultValue={from} className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground" /></label>
        <label className="grid gap-1 text-xs text-muted">إلى تاريخ<input type="date" name="to" defaultValue={to} className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground" /></label>
        <button type="submit" className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-primary">عرض</button>
      </form>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="ربح المبيعات قبل المصروفات" value={formatPrice(combinedProfit)} />
        <StatCard label="مصروفات الفترة" value={formatPrice(expensesTotal)} />
        <StatCard label="الصافي بعد المصروفات" value={formatPrice(netAfterExpenses)} tone={netAfterExpenses >= 0 ? "success" : "danger"} />
        <StatCard label="تكلفة البضاعة المباعة" value={formatPrice(Number(report?.cost ?? 0) + Number(externalReport?.cost_lyd ?? 0))} />
        <StatCard label="طلبات مرفوضة" value={formatNumber(Number(report?.rejected_count ?? 0))} />
        <StatCard label="طلبات راجعة" value={formatNumber(Number(report?.returned_orders_count ?? 0))} hint={`غير محسوبة كمبيعات · ${formatPrice(Number(report?.returned_orders_total ?? 0))}`} />
        <StatCard label="رسوم توصيل منفصلة" value={formatPrice(Number(report?.delivery_fees ?? 0))} hint="ليست ربحاً؛ تكلفة شركة التوصيل غير مسجلة هنا" />
        <StatCard label="مبيعات المتجر والخارجية" value={formatNumber(totalCount)} />
      </div>

      <Panel title={`تفاصيل المبيعات (${totalCount})`}>
        <Table>
          <thead>
            <tr>
              <th>التاريخ والمرجع</th>
              <th>المصدر</th>
              <th>صافي المنتجات</th>
              <th>الخصومات</th>
              <th>التكلفة</th>
              <th>التوصيل</th>
              <th>ربح البضاعة</th>
              <th>الأصناف</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <span className="block whitespace-nowrap">{row.reference}</span>
                  <span className="num block text-xs text-muted">{row.date.includes("T") ? formatDateTime(row.date) : row.date}</span>
                </td>
                <td>{row.source}</td>
                <td className="num">{formatPrice(row.revenue)}</td>
                <td className="num text-warning">{formatPrice(row.discount)}</td>
                <td className="num">{formatPrice(row.cost)}</td>
                <td className="num">{row.deliveryFee ? formatPrice(row.deliveryFee) : "—"}</td>
                <td className={`num font-bold ${row.profit >= 0 ? "text-success" : "text-danger"}`}>{formatPrice(row.profit)}</td>
                <td>
                  {row.items.length ? (
                    <details>
                      <summary className="cursor-pointer text-xs font-semibold text-primary-strong">{row.items.length} صنف</summary>
                      <div className="mt-2 min-w-64 space-y-2">
                        {row.items.map((item, index) => (
                          <div key={`${row.id}:${index}`} className="rounded-lg bg-surface-2 p-2 text-xs">
                            <p className="font-semibold">{item.name} × {item.quantity}</p>
                            <p className="mt-1 text-muted">صافي {formatPrice(item.revenue)} · خصم {formatPrice(item.discount)} · تكلفة {formatPrice(item.cost)}</p>
                            <p className={`font-semibold ${item.profit >= 0 ? "text-success" : "text-danger"}`}>ربح الصنف: {formatPrice(item.profit)}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : "—"}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="text-center text-muted">لا توجد مبيعات مسلّمة في هذه الفترة.</td></tr>}
          </tbody>
        </Table>
      </Panel>
      <p className="mt-3 text-xs text-muted">ربح الطلب والصنف = صافي سعر المنتجات بعد خصوماتها وتوزيع خصم الكوبون − تكلفة البضاعة المسجلة. صافي الفترة يطرح المصروفات المسجلة. لا تُطرح رسوم التوصيل لعدم وجود تكلفة مندوب فعلية مسجلة.</p>
      <Pagination page={page} pages={totalPages} basePath="/admin/reports/profitability" searchParams={params} />
    </div>
  );
}
