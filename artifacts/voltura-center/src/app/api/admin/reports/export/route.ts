import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";
import { paymentMethods, type PaymentMethod } from "@/lib/site";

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
  const supabase = await getAdminDataClient("reports", "export");
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return NextResponse.json({ error: "اختر نطاقاً زمنياً صحيحاً للتقرير" }, { status: 400 });
  }

  const [{ data, error }, { data: settings }] = await Promise.all([
    supabase.rpc("admin_report", { p_from: from, p_to: to }),
    supabase.from("store_settings").select("usd_to_lyd").eq("id", 1).maybeSingle(),
  ]);
  if (error || !data) return NextResponse.json({ error: "تعذر تحميل بيانات التقرير" }, { status: 500 });
  const { data: externalData, error: externalError } = await supabase.rpc("admin_external_sales_report", { p_from: from, p_to: to });
  if (externalError || !externalData) return NextResponse.json({ error: "تعذر تحميل بيانات المبيعات الخارجية" }, { status: 500 });
  const { data: customerRows, error: customerError } = await supabase
    .from("manual_sales")
    .select("id,customer_name,customer_phone,customer_city,payment_method,account_id")
    .gte("sale_date", from)
    .lte("sale_date", to);
  if (customerError) return NextResponse.json({ error: "تعذر تحميل بيانات زبائن المبيعات الخارجية" }, { status: 500 });
  const externalSaleCustomers = new Map((customerRows ?? []).map((sale) => [sale.id, sale]));

  const report = data as {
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
  const external = externalData as {
    sales_count: number;
    items_sold: number;
    net_sales_lyd: number;
    cost_lyd: number;
    by_day: { day: string; sales: number; net_sales_lyd: number; profit_lyd: number }[];
    sales: {
      id: string;
      date: string;
      source: "social_page" | "in_person";
      source_name: string | null;
      currency: string;
      account: string;
      total_original: number;
      total_lyd: number;
      items: {
        product: string;
        variant: string | null;
        sku: string | null;
        quantity: number;
        unit_price: number;
        line_total: number;
        cost_lyd: number;
      }[];
    }[];
  };
  const rate = Number(settings?.usd_to_lyd ?? 0);
  const rows: unknown[][] = [
    ["القسم", "المؤشر", "القيمة", "العملة"],
    ["ملخص", "من تاريخ", from, ""],
    ["ملخص", "إلى تاريخ", to, ""],
    ["ملخص", "عدد الطلبات المسلّمة", report.orders_count, "طلب"],
    ["ملخص", "الطلبات المرفوضة", report.rejected_count, "طلب"],
    ["ملخص", "الطلبيات الراجعة", report.returned_orders_count, "طلب"],
    ["ملخص", "قيمة الطلبيات الراجعة", report.returned_orders_total, "LYD"],
    ["ملخص", "القطع المباعة · المتجر والخارجي", report.items_sold + external.items_sold, "قطعة"],
    ["ملخص", "المبيعات قبل الخصومات · المتجر والخارجي", report.gross_sales + external.net_sales_lyd, "LYD"],
    ["ملخص", "خصومات المنتجات", report.product_discounts, "LYD"],
    ["ملخص", "خصومات الكوبونات", report.coupon_discounts, "LYD"],
    ["ملخص", "صافي المبيعات · المتجر والخارجي", report.net_sales + external.net_sales_lyd, "LYD"],
    ["ملخص", "رسوم التوصيل", report.delivery_fees, "LYD"],
    ["ملخص", "تكلفة المنتجات المباعة · المتجر والخارجي", report.cost + external.cost_lyd, "LYD"],
    ["ملخص", "صافي الربح · المتجر والخارجي", report.profit + external.net_sales_lyd - external.cost_lyd, "LYD"],
    ["ملخص", "صافي الربح بالدولار بسعر التقرير الحالي", rate > 0 ? Number(((report.profit + external.net_sales_lyd - external.cost_lyd) / rate).toFixed(2)) : "", "USD"],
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
  rows.push(
    ["المبيعات الخارجية", "عدد العمليات", external.sales_count, "عملية"],
    ["المبيعات الخارجية", "إجمالي المبيعات", external.net_sales_lyd, "LYD"],
    ["المبيعات الخارجية", "تكلفة الأصناف", external.cost_lyd, "LYD"],
    ...external.by_day.flatMap((day) => [
      ["مبيعات خارجية حسب اليوم", day.day, day.sales, "عملية"],
      ["مبيعات خارجية حسب اليوم", day.day, day.net_sales_lyd, "LYD"],
      ["ربح مبيعات خارجية حسب اليوم", day.day, day.profit_lyd, "LYD"],
    ]),
    ...external.sales.flatMap((sale) => {
      const source = sale.source === "social_page" ? "صفحة تواصل" : "بيع حضوري";
      const customer = externalSaleCustomers.get(sale.id);
      const paymentMethod = customer?.payment_method
        ?? (customer?.account_id === "cash_lyd" || customer?.account_id === "cash_usd" ? "cash" : "bank_transfer");
      return [
        ["عملية بيع خارجية", sale.date, source, sale.source_name ?? "", customer?.customer_name ?? "", customer?.customer_phone ?? "", customer?.customer_city ?? "", paymentMethods[paymentMethod as PaymentMethod]?.short ?? paymentMethod, sale.account, sale.total_original, sale.currency, sale.total_lyd, "LYD"],
        ...sale.items.map((item) => [
          "صنف بيع خارجي",
          sale.date,
          item.product,
          item.variant ?? "",
          item.sku ?? "",
          item.quantity,
          item.unit_price,
          sale.currency,
          item.line_total,
          item.cost_lyd,
          "LYD",
        ]),
      ];
    }),
  );
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  await recordCsvDownload("reports", { from, to }, `sales-report-${from}-${to}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-report-${from}-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
