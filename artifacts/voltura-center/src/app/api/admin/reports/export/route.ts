import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { paymentMethods, type PaymentMethod } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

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

export async function GET(request: NextRequest) {
  await requireAdmin();
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return NextResponse.json({ error: "اختر نطاقاً زمنياً صحيحاً للتقرير" }, { status: 400 });
  }

  const supabase = await createClient();
  const [{ data, error }, { data: settings }] = await Promise.all([
    supabase.rpc("admin_report", { p_from: from, p_to: to }),
    supabase.from("store_settings").select("usd_to_lyd").eq("id", 1).maybeSingle(),
  ]);
  if (error || !data) return NextResponse.json({ error: "تعذر تحميل بيانات التقرير" }, { status: 500 });

  const report = data as {
    orders_count: number;
    cancelled_count: number;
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
  const rate = Number(settings?.usd_to_lyd ?? 0);
  const rows: unknown[][] = [
    ["القسم", "المؤشر", "القيمة", "العملة"],
    ["ملخص", "من تاريخ", from, ""],
    ["ملخص", "إلى تاريخ", to, ""],
    ["ملخص", "عدد الطلبات المسلّمة", report.orders_count, "طلب"],
    ["ملخص", "الطلبات الملغاة", report.cancelled_count, "طلب"],
    ["ملخص", "الطلبات المرفوضة", report.rejected_count, "طلب"],
    ["ملخص", "الطلبيات الراجعة", report.returned_orders_count, "طلب"],
    ["ملخص", "قيمة الطلبيات الراجعة", report.returned_orders_total, "LYD"],
    ["ملخص", "القطع المباعة", report.items_sold, "قطعة"],
    ["ملخص", "المبيعات قبل الخصومات", report.gross_sales, "LYD"],
    ["ملخص", "خصومات المنتجات", report.product_discounts, "LYD"],
    ["ملخص", "خصومات الكوبونات", report.coupon_discounts, "LYD"],
    ["ملخص", "صافي المبيعات", report.net_sales, "LYD"],
    ["ملخص", "رسوم التوصيل", report.delivery_fees, "LYD"],
    ["ملخص", "تكلفة المنتجات المباعة", report.cost, "LYD"],
    ["ملخص", "صافي الربح", report.profit, "LYD"],
    ["ملخص", "صافي الربح بالدولار بسعر التقرير الحالي", rate > 0 ? Number((report.profit / rate).toFixed(2)) : "", "USD"],
    ["ملخص", "سعر الدولار الحالي", rate, "LYD لكل USD"],
    ...report.by_day.map((day) => ["حسب اليوم", day.day, day.orders, "طلب"] as unknown[]),
    ...report.by_day.map((day) => ["مبيعات اليوم", day.day, day.net_sales, "LYD"] as unknown[]),
    ...report.by_day.map((day) => ["ربح اليوم", day.day, day.profit, "LYD"] as unknown[]),
    ...(Object.entries(report.by_payment).map(([method, count]) => [
      "طرق الدفع",
      paymentMethods[method as PaymentMethod]?.label ?? method,
      count ?? 0,
      "طلب",
    ])),
    ...report.top_products.flatMap((product) => [
      ["الأكثر مبيعاً · كمية", product.name, product.quantity, "قطعة"],
      ["الأكثر مبيعاً · إيراد", product.name, product.revenue, "LYD"],
      ["الأكثر مبيعاً · خصم", product.name, product.discount, "LYD"],
      ["الأكثر مبيعاً · ربح", product.name, product.profit, "LYD"],
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-report-${from}-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
