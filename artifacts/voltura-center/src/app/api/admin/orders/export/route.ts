import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";
import { orderStatuses, paymentMethods, type OrderStatus, type PaymentMethod } from "@/lib/site";

export const dynamic = "force-dynamic";
const pageSize = 1000;
const statuses = new Set(Object.keys(orderStatuses));

function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function csvCell(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function tripoliStart(day: string) {
  return new Date(`${day}T00:00:00+02:00`).toISOString();
}

function tripoliEndExclusive(day: string) {
  const next = new Date(`${day}T00:00:00+02:00`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

export async function GET(request: NextRequest) {
  const supabase = await getAdminDataClient("orders", "export");
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  const requestedStatus = request.nextUrl.searchParams.get("status");
  const status = requestedStatus && statuses.has(requestedStatus) ? requestedStatus as OrderStatus : null;
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return NextResponse.json({ error: "اختر نطاقاً زمنياً صحيحاً للطلبات" }, { status: 400 });
  }
  if (requestedStatus && !status) return NextResponse.json({ error: "حالة الطلب غير صحيحة" }, { status: 400 });

  const orders: {
    id: string;
    order_number: string;
    customer_name: string;
    phone: string;
    city_name: string;
    subtotal: number;
    product_discount: number;
    coupon_discount: number;
    delivery_fee: number;
    total: number;
    payment_total: number;
    payment_currency: string;
    payment_exchange_rate_lyd: number | null;
    status: string;
    payment_method: string;
    created_at: string;
  }[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("orders")
      .select("id,order_number,customer_name,phone,city_name,subtotal,product_discount,coupon_discount,delivery_fee,total,payment_total,payment_currency,payment_exchange_rate_lyd,status,payment_method,created_at")
      .gte("created_at", tripoliStart(from))
      .lt("created_at", tripoliEndExclusive(to))
      .order("created_at", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "تعذر تحميل سجل الطلبات" }, { status: 500 });
    orders.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }

  const items: {
    order_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    unit_sale_price: number;
    line_total: number;
    unit_sale_price_usd: number | null;
    line_total_usd: number | null;
  }[] = [];
  for (let offset = 0; offset < orders.length; offset += 100) {
    const ids = orders.slice(offset, offset + 100).map((order) => order.id);
    const { data, error } = await supabase.from("order_items")
      .select("order_id,product_name,quantity,unit_price,unit_sale_price,line_total,unit_sale_price_usd,line_total_usd")
      .in("order_id", ids)
      .order("order_id")
      .order("id");
    if (error) return NextResponse.json({ error: "تعذر تحميل أصناف الطلبات" }, { status: 500 });
    items.push(...(data ?? []));
  }

  const itemsByOrder = new Map<string, typeof items>();
  for (const item of items) itemsByOrder.set(item.order_id, [...(itemsByOrder.get(item.order_id) ?? []), item]);
  const rows: unknown[][] = [[
    "رقم الطلب", "التاريخ", "العميل", "الهاتف", "المدينة", "الحالة", "طريقة الدفع",
    "المنتج", "الكمية", "السعر الأصلي بالدينار", "سعر البيع للوحدة بالدينار", "إجمالي المنتج بالدينار",
    "سعر البيع للوحدة بالدولار", "إجمالي المنتج بالدولار",
    "المجموع قبل الخصم بالدينار", "خصم المنتجات بالدينار", "خصم الكوبون بالدينار", "رسوم التوصيل بالدينار",
    "عملة السداد", "المبلغ المطلوب", "سعر الدولار وقت الطلب بالدينار", "الإجمالي المحاسبي بالدينار",
  ]];
  for (const order of orders) {
    const orderItems = itemsByOrder.get(order.id) ?? [];
    const productRows = orderItems.length ? orderItems : [null];
    for (const item of productRows) {
      rows.push([
        order.order_number,
        order.created_at,
        order.customer_name,
        order.phone,
        order.city_name,
        orderStatuses[order.status as OrderStatus]?.label ?? order.status,
        paymentMethods[order.payment_method as PaymentMethod]?.label ?? order.payment_method,
        item?.product_name ?? "",
        item?.quantity ?? "",
        item?.unit_price ?? "",
        item?.unit_sale_price ?? "",
        item?.line_total ?? "",
        item?.unit_sale_price_usd ?? "",
        item?.line_total_usd ?? "",
        order.subtotal,
        order.product_discount,
        order.coupon_discount,
        order.delivery_fee,
        order.payment_currency,
        order.payment_total,
        order.payment_exchange_rate_lyd ?? "",
        order.total,
      ]);
    }
  }
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  await recordCsvDownload("orders", { from, to }, `orders-${from}-${to}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${from}-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
