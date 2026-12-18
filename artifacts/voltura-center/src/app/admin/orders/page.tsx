import Link from "next/link";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { orderStatuses, paymentMethods } from "@/lib/site";
import { formatDateTime, formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { StatusBadge } from "@/components/cart/order-details";
import { Pagination } from "@/components/listing/pagination";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { hasAdminPermission } from "@/lib/admin-permissions";

export const metadata = { title: "الطلبات" };
const PAGE = 20;
const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
const isFilterableOrderStatus = (key: string): key is keyof typeof orderStatuses =>
  key in orderStatuses;

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const current = await requireAdminPermission("orders", "view");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && isFilterableOrderStatus(sp.status) ? sp.status : undefined;
  const q =
    typeof sp.q === "string"
      ? sp.q.normalize("NFKC").replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80)
      : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const today = todayInTripoli();
  const from = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : `${today.slice(0, 7)}-01`;
  const to = typeof sp.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;

  const supabase = await getAdminDataClient("orders");
  let query = supabase
    .from("orders")
    .select("id, order_number, customer_name, phone, city_name, total, payment_total, payment_currency, status, payment_method, payment_received_at, created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (q) query = query.or(`order_number.ilike.%${q}%,phone.ilike.%${q}%,customer_name.ilike.%${q}%`);
  const { data: orders, count } = await query.range((page - 1) * PAGE, page * PAGE - 1);

  const tabs = [
    { key: undefined, label: "الكل" },
    ...Object.entries(orderStatuses).filter(([key]) => isFilterableOrderStatus(key)).map(([key, s]) => ({
      key,
      label: key === "not_delivered" ? "الطلبيات الراجعة" : s.label,
    })),
  ];

  return (
    <div>
      <AdminPageHeader title="الطلبات" description={`${count ?? 0} طلب`} />
      {hasAdminPermission(current.profile?.admin_permissions, "orders", "export") && (
      <Panel title="تصدير سجل المبيعات والطلبات">
        <form action="/admin/orders/export" method="get" className="flex flex-wrap items-end gap-3 p-4">
          <Field label="من تاريخ" htmlFor="orders-export-from">
            <Input id="orders-export-from" name="from" type="date" defaultValue={from} required dir="ltr" />
          </Field>
          <Field label="إلى تاريخ" htmlFor="orders-export-to">
            <Input id="orders-export-to" name="to" type="date" defaultValue={to} required dir="ltr" />
          </Field>
          {status && <input type="hidden" name="status" value={status} />}
          <Button type="submit">تنزيل CSV</Button>
          <p className="w-full text-xs text-muted">صف لكل منتج داخل الطلب، مع إجماليات الطلب وبيانات العميل الأساسية.</p>
        </form>
      </Panel>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.key ? `/admin/orders?status=${t.key}` : "/admin/orders"}
            className={cn("rounded-xl px-3 py-1.5 text-sm font-medium", status === t.key ? "bg-ink text-primary" : "bg-surface hover:bg-surface-2")}
          >
            {t.label}
          </Link>
        ))}
        <form className="ms-auto" action="/admin/orders">
          {status && <input type="hidden" name="status" value={status} />}
          <label htmlFor="order-q" className="sr-only">بحث</label>
          <input id="order-q" name="q" defaultValue={q} placeholder="رقم الطلب، الهاتف أو الاسم" className="h-9 w-64 rounded-xl border border-border bg-surface px-3 text-sm" />
        </form>
      </div>
      <Panel>
        <Table>
          <thead>
            <tr>
              <th>الطلب</th>
              <th>العميل</th>
              <th>المدينة</th>
              <th>الدفع</th>
              <th>المبلغ المطلوب</th>
              <th>الحالة</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {(orders ?? []).map((o) => (
              <tr key={o.id}>
                <td>
                  <Link href={`/admin/orders/${o.id}`} className="num font-semibold text-primary-strong">{o.order_number}</Link>
                </td>
                <td>
                  {o.customer_name}
                  <span className="num block text-xs text-muted" dir="ltr" style={{ textAlign: "end" }}>{o.phone}</span>
                </td>
                <td>{o.city_name}</td>
                <td className="text-xs">
                  {paymentMethods[o.payment_method].short}
                  {o.payment_received_at && <span className="mt-1 block text-[10px] font-semibold text-success">تم استلام التحويل</span>}
                </td>
                <td className="num font-semibold">
                  {o.payment_currency === "USD" ? formatUsd(o.payment_total) : formatPrice(o.payment_total)}
                  {o.payment_currency === "USD" && (
                    <span className="mt-1 block text-[10px] font-normal text-muted">محاسبي: {formatPrice(o.total)}</span>
                  )}
                </td>
                <td><StatusBadge status={o.status} /></td>
                <td className="text-xs text-muted">{formatDateTime(o.created_at)}</td>
              </tr>
            ))}
            {!orders?.length && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-muted">لا توجد طلبات</td>
              </tr>
            )}
          </tbody>
        </Table>
      </Panel>
      <Pagination page={page} pages={Math.max(1, Math.ceil((count ?? 0) / PAGE))} basePath="/admin/orders" searchParams={sp} />
    </div>
  );
}
