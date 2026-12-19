import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";
import type { Database } from "@/lib/supabase/database.types";

type Receipt = Database["public"]["Tables"]["inventory_receipts"]["Row"];
type ReceiptItem = Database["public"]["Tables"]["inventory_receipt_items"]["Row"];
const pageSize = 1000;

export const dynamic = "force-dynamic";

function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function chunks<T>(values: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

export async function GET(request: NextRequest) {
  const supabase = await getAdminDataClient("shipments", "export");
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return NextResponse.json({ error: "اختر نطاقاً زمنياً صحيحاً للشحنات" }, { status: 400 });
  }

  const receipts: Receipt[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("inventory_receipts")
      .select("*")
      .gte("received_on", from)
      .lte("received_on", to)
      .order("received_on", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) return NextResponse.json({ error: "تعذر تحميل سجل الشحنات" }, { status: 500 });
    receipts.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }

  const items: ReceiptItem[] = [];
  const receiptIds = receipts.map((receipt) => receipt.id);
  for (const receiptBatch of chunks(receiptIds, 100)) {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("inventory_receipt_items")
        .select("*")
        .in("receipt_id", receiptBatch)
        .order("receipt_id")
        .order("id")
        .range(offset, offset + pageSize - 1);
      if (error) return NextResponse.json({ error: "تعذر تحميل أصناف الشحنات" }, { status: 500 });
      items.push(...(data ?? []));
      if (!data || data.length < pageSize) break;
    }
  }

  const suppliers = new Map<number, string>();
  const supplierIds = [...new Set(receipts.map((receipt) => receipt.supplier_id))];
  for (const supplierBatch of chunks(supplierIds, 500)) {
    const { data, error } = await supabase.from("accounting_suppliers").select("id,name").in("id", supplierBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل أسماء الموردين" }, { status: 500 });
    for (const supplier of data ?? []) suppliers.set(supplier.id, supplier.name);
  }

  const productIds = [...new Set(items.map((item) => item.product_id))];
  const variantIds = [...new Set(items.flatMap((item) => item.variant_id === null ? [] : [item.variant_id]))];
  const products = new Map<number, { name: string; sku: string | null; stock: number }>();
  const variants = new Map<number, { color_name: string; sku: string | null; stock: number }>();
  for (const productBatch of chunks(productIds, 500)) {
    const { data, error } = await supabase.from("products").select("id,name,sku,stock").in("id", productBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل بيانات المنتجات" }, { status: 500 });
    for (const product of data ?? []) products.set(product.id, product);
  }
  for (const variantBatch of chunks(variantIds, 500)) {
    const { data, error } = await supabase.from("product_variants").select("id,color_name,sku,stock").in("id", variantBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل بيانات ألوان المنتجات" }, { status: 500 });
    for (const variant of data ?? []) variants.set(variant.id, variant);
  }

  const receiptById = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  const header = [
    "تاريخ الاستلام",
    "المورد",
    "رقم الفاتورة",
    "رقم الشحنة",
    "المنتج",
    "SKU",
    "اللون",
    "الكمية المستلمة",
    "الوحدة",
    "التكلفة الواصلة للقطعة بالدولار",
    "إجمالي التكلفة الواصلة بالدولار",
    "التكلفة الواصلة للقطعة بالدينار",
    "إجمالي التكلفة الواصلة بالدينار",
    "المسدد قبل إدخال الشحنة بالدينار",
    "المخزون الحالي",
  ];
  const rows = [header.map(csvCell).join(",")];
  for (const item of items) {
    const receipt = receiptById.get(item.receipt_id);
    if (!receipt) continue;
    const product = products.get(item.product_id);
    const variant = item.variant_id === null ? undefined : variants.get(item.variant_id);
    const landedUsd = item.landed_cost_usd === null ? null : Number(item.landed_cost_usd);
    const landedLyd = Number(item.landed_cost_lyd);
    const quantity = Number(item.quantity);
    const currentStock = item.variant_id === null ? product?.stock : variant?.stock;
    rows.push([
      receipt.received_on,
      suppliers.get(receipt.supplier_id) ?? "",
      receipt.invoice_ref ?? "",
      receipt.id,
      product?.name ?? item.product_name,
      variant?.sku ?? product?.sku ?? "",
      variant?.color_name ?? "",
      quantity,
      "قطعة",
      landedUsd === null ? "" : (landedUsd / quantity).toFixed(2),
      landedUsd === null ? "" : landedUsd.toFixed(2),
      (landedLyd / quantity).toFixed(0),
      landedLyd.toFixed(0),
      Number(receipt.paid_before_system_lyd ?? 0),
      currentStock ?? "",
    ].map(csvCell).join(","));
  }

  const csv = `\uFEFF${rows.join("\r\n")}`;
  await recordCsvDownload("purchases", { from, to }, `shipment-record-${from}-${to}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="shipment-record-${from}-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
