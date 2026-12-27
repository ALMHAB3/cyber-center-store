import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";
import { summarizeSupplierPayments } from "@/lib/shipment-payment-summary";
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

  const pendingLinesByReceipt = new Map<string, Record<string, unknown>[]>();
  for (const receipt of receipts) {
    const lines = Array.isArray(receipt.pending_items)
      ? receipt.pending_items as Record<string, unknown>[]
      : [];
    if (lines.length) pendingLinesByReceipt.set(receipt.id, lines);
  }
  const pendingLines = [...pendingLinesByReceipt.values()].flat();
  const pendingProductIds = pendingLines
    .map((line) => Number(line.product_id))
    .filter((id) => Number.isInteger(id) && id > 0);
  const productIds = [...new Set([...items.map((item) => item.product_id), ...pendingProductIds])];
  const variantIds = [...new Set([
    ...items.flatMap((item) => item.variant_id === null ? [] : [item.variant_id]),
    ...pendingLines.map((line) => Number(line.variant_id)).filter((id) => Number.isInteger(id) && id > 0),
  ])];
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
  const supplierPaymentsByReceipt = new Map<string, { amount_lyd: number; payment_type: string }[]>();
  for (const receiptBatch of chunks(receiptIds, 100)) {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("supplier_payments")
        .select("receipt_id,amount_lyd,payment_type")
        .in("receipt_id", receiptBatch)
        .order("receipt_id")
        .order("id")
        .range(offset, offset + pageSize - 1);
      if (error) return NextResponse.json({ error: "تعذر تحميل تصنيفات دفعات الموردين" }, { status: 500 });
      for (const payment of data ?? []) {
        supplierPaymentsByReceipt.set(payment.receipt_id, [
          ...(supplierPaymentsByReceipt.get(payment.receipt_id) ?? []),
          payment,
        ]);
      }
      if (!data || data.length < pageSize) break;
    }
  }
  const header = [
    "الحالة",
    "تاريخ الوصول / الموعد المتوقع",
    "المورد",
    "رقم الفاتورة",
    "رقم الشحنة",
    "المنتج",
    "SKU",
    "اللون",
    "الكمية المستلمة",
    "الوحدة",
    "تكلفة الوحدة بالدولار (واصلة أو فاتورة)",
    "إجمالي الصنف بالدولار (واصل أو فاتورة)",
    "تكلفة الوحدة بالدينار بعد الوصول",
    "إجمالي الصنف بالدينار بعد الوصول",
    "المسدد قبل إدخال الشحنة بالدينار",
    "تصنيف المسدد قبل النظام",
    "المسدد للبضائع بالدينار",
    "المسدد للشحن والتخليص بالدينار",
    "دفعات غير مصنفة بالدينار",
    "إجمالي المتبقي بالدينار",
    "المخزون الحالي",
    "عملة فاتورة المورد",
    "إجمالي فاتورة البضائع بالعملة الأصلية",
    "سعر الصرف (يوان لكل دولار)",
    "تكلفة الوحدة بعملة الفاتورة",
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
    const paymentSummary = summarizeSupplierPayments(receipt, supplierPaymentsByReceipt.get(receipt.id) ?? []);
    rows.push([
      "وصلت",
      receipt.arrived_on ?? receipt.received_on,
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
      receipt.paid_before_system_type === "goods" ? "البضاعة" : receipt.paid_before_system_type === "shipping" ? "الشحن والتخليص" : "غير مصنف",
      paymentSummary.goodsPaid,
      paymentSummary.shippingPaid,
      paymentSummary.unclassifiedPaid,
      paymentSummary.totalDue,
      currentStock ?? "",
       receipt.supplier_invoice_currency,
       Number(receipt.supplier_invoice_total_original ?? 0).toFixed(2),
       receipt.supplier_invoice_currency === "CNY" ? Number(receipt.supplier_invoice_fx_rate_cny_per_usd).toString() : "",
       Number(item.supplier_unit_cost_original ?? item.unit_cost_usd ?? 0).toFixed(2),
    ].map(csvCell).join(","));
  }

  for (const receipt of receipts.filter((item) => item.status === "in_transit")) {
    for (const line of pendingLinesByReceipt.get(receipt.id) ?? []) {
      const productId = Number(line.product_id);
      const variantId = Number(line.variant_id);
      const newProduct = line.new_product && typeof line.new_product === "object"
        ? line.new_product as Record<string, unknown>
        : null;
      const product = products.get(productId);
      const variant = Number.isInteger(variantId) ? variants.get(variantId) : undefined;
      const quantity = Number(line.quantity);
      const unitCostUsd = Number(line.unit_cost_usd);
      const unitCostOriginal = Number(line.unit_cost_invoice ?? line.unit_cost_usd);
      const paymentSummary = summarizeSupplierPayments(receipt, supplierPaymentsByReceipt.get(receipt.id) ?? []);
      rows.push([
        "في الطريق",
        receipt.expected_arrival_on ?? "",
        suppliers.get(receipt.supplier_id) ?? "",
        receipt.invoice_ref ?? "",
        receipt.id,
        typeof newProduct?.name === "string" ? newProduct.name : product?.name ?? "",
        typeof newProduct?.sku === "string" ? newProduct.sku : variant?.sku ?? product?.sku ?? "",
        variant?.color_name ?? "",
        quantity,
        "قطعة",
        Number.isFinite(unitCostUsd) ? unitCostUsd.toFixed(2) : "",
        Number.isFinite(unitCostUsd * quantity) ? (unitCostUsd * quantity).toFixed(2) : "",
        "",
        "",
        Number(receipt.paid_before_system_lyd ?? 0),
        receipt.paid_before_system_type === "goods" ? "البضاعة" : receipt.paid_before_system_type === "shipping" ? "الشحن والتخليص" : "غير مصنف",
        paymentSummary.goodsPaid,
        paymentSummary.shippingPaid,
        paymentSummary.unclassifiedPaid,
        paymentSummary.totalDue,
        "لم يدخل المخزون بعد",
        receipt.supplier_invoice_currency,
        Number(receipt.supplier_invoice_total_original ?? 0).toFixed(2),
        receipt.supplier_invoice_currency === "CNY" ? Number(receipt.supplier_invoice_fx_rate_cny_per_usd).toString() : "",
        Number.isFinite(unitCostOriginal) ? unitCostOriginal.toFixed(2) : "",
      ].map(csvCell).join(","));
    }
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
