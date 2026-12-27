import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";

function csvCell(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function GET(request: NextRequest) {
  const supabase = await getAdminDataClient("daily_sales", "export");
  const day = request.nextUrl.searchParams.get("day");
  if (!isValidDate(day)) return NextResponse.json({ error: "اختر تاريخاً صحيحاً" }, { status: 400 });

  const { data, error } = await supabase.rpc("product_manager_daily_sales_with_external", { p_day: day });
  if (error) return NextResponse.json({ error: "تعذر تحميل إجماليات المبيعات" }, { status: 500 });
  const totals = data?.[0];
  const csv = `\uFEFF${[
    ["التاريخ", "صافي المبيعات بالدينار", "طلبات المتجر المسلّمة", "المبيعات الخارجية", "القطع المباعة"],
    [day, Number(totals?.net_sales ?? 0), Number(totals?.store_orders_count ?? 0), Number(totals?.external_sales_count ?? 0), Number(totals?.items_sold ?? 0)],
  ].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  await recordCsvDownload("daily_sales", { day }, `daily-sales-${day}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="daily-sales-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
