import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";
import type { Database } from "@/lib/supabase/database.types";

type Income = Database["public"]["Tables"]["accounting_external_income"]["Row"];
type SupplierPayment = Database["public"]["Tables"]["supplier_payments"]["Row"];
type ExpensePayment = Database["public"]["Tables"]["accounting_expense_payments"]["Row"];
const pageSize = 1000;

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

function chunks<T>(values: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

function paymentLabel(method: string) {
  const labels: Record<string, string> = {
    cash: "نقداً",
    bank_transfer: "تحويل مصرفي",
    onepay: "تحويل مصرفي",
    lypay: "تحويل مصرفي",
  };
  return labels[method] ?? method;
}

export async function GET(request: NextRequest) {
  const supabase = await getAdminDataClient("treasury", "export");
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return NextResponse.json({ error: "اختر نطاقاً زمنياً صحيحاً للخزينة" }, { status: 400 });
  }

  const [openingResponse] = await Promise.all([
    supabase.from("accounting_opening_balances").select("*").eq("id", 1).maybeSingle(),
  ]);
  const incomes: Income[] = [];
  const supplierPayments: SupplierPayment[] = [];
  const expensePayments: ExpensePayment[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("accounting_external_income").select("*")
      .gte("received_on", from).lte("received_on", to).order("received_on").order("id")
      .range(offset, offset + pageSize - 1);
    if (error) return NextResponse.json({ error: "تعذر تحميل سجل المقبوضات" }, { status: 500 });
    incomes.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("supplier_payments").select("*")
      .gte("paid_on", from).lte("paid_on", to).order("paid_on").order("id")
      .range(offset, offset + pageSize - 1);
    if (error) return NextResponse.json({ error: "تعذر تحميل دفعات الموردين" }, { status: 500 });
    supplierPayments.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("accounting_expense_payments").select("*")
      .gte("paid_on", from).lte("paid_on", to).order("paid_on").order("id")
      .range(offset, offset + pageSize - 1);
    if (error) return NextResponse.json({ error: "تعذر تحميل إيصالات الصرف" }, { status: 500 });
    expensePayments.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  if (openingResponse.error) return NextResponse.json({ error: "تعذر تحميل الأرصدة الافتتاحية" }, { status: 500 });
  const receiptIds = [...new Set(supplierPayments.map((payment) => payment.receipt_id))];
  const expenseIds = [...new Set(expensePayments.map((payment) => payment.expense_id))];
  const receipts = new Map<string, { invoice_ref: string | null; supplier_id: number }>();
  const suppliers = new Map<number, string>();
  const expenses = new Map<number, { category: string; description: string; expense_type: string; currency: string; exchange_rate_lyd: number }>();

  for (const receiptBatch of chunks(receiptIds, 500)) {
    const { data, error } = await supabase.from("inventory_receipts").select("id,invoice_ref,supplier_id").in("id", receiptBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل فواتير الموردين" }, { status: 500 });
    for (const receipt of data ?? []) receipts.set(receipt.id, receipt);
  }
  const supplierIds = [...new Set([...receipts.values()].map((receipt) => receipt.supplier_id))];
  for (const supplierBatch of chunks(supplierIds, 500)) {
    const { data, error } = await supabase.from("accounting_suppliers").select("id,name").in("id", supplierBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل أسماء الموردين" }, { status: 500 });
    for (const supplier of data ?? []) suppliers.set(supplier.id, supplier.name);
  }
  for (const expenseBatch of chunks(expenseIds, 500)) {
    const { data, error } = await supabase.from("accounting_expenses").select("id,category,description,expense_type,currency,exchange_rate_lyd").in("id", expenseBatch);
    if (error) return NextResponse.json({ error: "تعذر تحميل بيانات المصروفات" }, { status: 500 });
    for (const expense of data ?? []) expenses.set(expense.id, expense);
  }

  const header = [
    "التاريخ",
    "نوع الحركة",
    "فئة دفعة المورد",
    "البيان",
    "المرجع",
    "المبلغ الأصلي",
    "العملة",
    "سعر الصرف إلى الدينار",
    "المبلغ بالدينار",
    "طريقة الدفع",
    "المصرف",
    "ملاحظات",
  ];
  const rows: string[][] = [header.map(csvCell)];

  for (const income of incomes) {
    rows.push([
      income.received_on, "قبض خارجي", "", `${income.category} · ${income.description}`, `IN-${income.id}`,
      income.amount_original, income.currency, income.exchange_rate_lyd, income.amount_lyd,
      paymentLabel(income.payment_method), income.bank_name ?? "", "",
    ].map(csvCell));
  }
  for (const payment of supplierPayments) {
    const receipt = receipts.get(payment.receipt_id);
    const originalCurrency = payment.amount_usd === null ? "LYD" : "USD";
    const originalAmount = payment.amount_usd === null ? payment.amount_lyd : payment.amount_usd;
    const rate = payment.amount_usd === null ? 1 : payment.exchange_rate;
    rows.push([
      payment.paid_on,
      "صرف لمورد",
      payment.payment_type === "goods" ? "البضاعة" : payment.payment_type === "shipping" ? "الشحن والتخليص" : "غير مصنفة",
      suppliers.get(receipt?.supplier_id ?? -1) ?? "مورد",
      receipt?.invoice_ref ?? payment.receipt_id,
      originalAmount,
      originalCurrency,
      payment.exchange_rate ?? rate,
      payment.amount_lyd,
      paymentLabel(payment.payment_method),
      payment.bank_name ?? "",
      payment.notes,
    ].map(csvCell));
  }
  for (const payment of expensePayments) {
    const expense = expenses.get(payment.expense_id);
    const currency = expense?.currency ?? "LYD";
    const rate = Number(expense?.exchange_rate_lyd ?? 1);
    rows.push([
      payment.paid_on,
      expense?.expense_type === "salary" ? "صرف راتب" : "صرف مصروف",
      "",
      expense ? `${expense.category} · ${expense.description}` : "مصروف",
      `EXP-${payment.expense_id}`,
      currency === "USD" && rate > 0 ? Number(payment.amount_lyd) / rate : payment.amount_lyd,
      currency,
      rate,
      payment.amount_lyd,
      paymentLabel(payment.payment_method),
      payment.bank_name ?? "",
      payment.notes,
    ].map(csvCell));
  }

  const opening = openingResponse.data;
  if (opening && opening.as_of_date >= from && opening.as_of_date <= to) {
    rows.push([
      opening.as_of_date,
      "أرصدة افتتاحية",
      "النقدية والبنك",
      "OPENING",
      Number(opening.cash_lyd) + Number(opening.bank_lyd),
      "LYD",
      1,
      Number(opening.cash_lyd) + Number(opening.bank_lyd),
      "",
      "",
      `ذمم مدينة ${opening.receivables_lyd} · مستحقات موردين ${opening.supplier_payables_lyd} · التزامات أخرى ${opening.other_liabilities_lyd}`,
    ].map(csvCell));
  }

  rows.splice(1, rows.length - 1, ...rows.slice(1).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const csv = `\uFEFF${rows.map((row) => row.join(",")).join("\r\n")}`;
  await recordCsvDownload("treasury", { from, to }, `treasury-record-${from}-${to}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="treasury-record-${from}-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
