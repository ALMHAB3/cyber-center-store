import Link from "next/link";
import { query, queryOne, type OrderStatus, type PaymentMethod } from "@/lib/db";
import { orderStatuses, paymentMethods } from "@/lib/site";
import { formatDateTime, formatPrice } from "@/lib/format";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { StatusBadge } from "@/components/cart/order-details";
import { Pagination } from "@/components/listing/pagination";
import { cn } from "@/lib/cn";

export const metadata = { title: "الطلبات" };
const PAGE = 20;

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const sp = await searchParams;
  const status =
    typeof sp.status === "string" && sp.status in orderStatuses
      ? (sp.status as keyof typeof orderStatuses)
      : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim().replace(/[%,()]/g, "") : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const conditions: string[] = [];
  const params: unknown[] = [];
  const push = (val: unknown) => {
    params.push(val);
    return `$${params.length}`;
  };
  if (status) conditions.push(`status = ${push(status)}::public.order_status`);
  if (q) {
    const p = push(`%${q}%`);
    conditions.push(`(order_number ILIKE ${p} OR phone ILIKE ${p} OR customer_name ILIKE ${p})`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRow = await queryOne<{ cnt: number }>(`SELECT COUNT(*)::bigint AS cnt FROM public.orders ${where}`, params);
  const count = countRow?.cnt ?? 0;

  const limitParam = push(PAGE);
  const offsetParam = push((page - 1) * PAGE);
  const orders = await query<{
    id: string;
    order_number: string;
    customer_name: string;
    phone: string;
    city_name: string;
    total: number;
    status: OrderStatus;
    payment_method: PaymentMethod;
    created_at: string;
  }>(
    `SELECT id, order_number, customer_name, phone, city_name, total, status, payment_method, created_at
     FROM public.orders ${where}
     ORDER BY created_at DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params,
  );

  const tabs = [{ key: undefined, label: "الكل" }, ...Object.entries(orderStatuses).map(([key, s]) => ({ key, label: s.label }))];

  return (
    <div>
      <AdminPageHeader title="الطلبات" description={`${count} طلب`} />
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
              <th>الإجمالي</th>
              <th>الحالة</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>
                  <Link href={`/admin/orders/${o.id}`} className="num font-semibold text-primary-strong">{o.order_number}</Link>
                </td>
                <td>
                  {o.customer_name}
                  <span className="num block text-xs text-muted" dir="ltr" style={{ textAlign: "end" }}>{o.phone}</span>
                </td>
                <td>{o.city_name}</td>
                <td className="text-xs">{paymentMethods[o.payment_method].short}</td>
                <td className="num font-semibold">{formatPrice(o.total)}</td>
                <td><StatusBadge status={o.status} /></td>
                <td className="text-xs text-muted">{formatDateTime(o.created_at)}</td>
              </tr>
            ))}
            {!orders.length && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-muted">لا توجد طلبات</td>
              </tr>
            )}
          </tbody>
        </Table>
      </Panel>
      <Pagination page={page} pages={Math.max(1, Math.ceil(count / PAGE))} basePath="/admin/orders" searchParams={sp} />
    </div>
  );
}
