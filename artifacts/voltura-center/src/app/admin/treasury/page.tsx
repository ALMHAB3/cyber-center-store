import {
  ArrowDownLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  CircleDollarSign,
  Landmark,
  Package,
  Scale,
  Wallet,
} from "lucide-react";
import { recordSupplierPayment, saveTreasuryCashOut, saveTreasuryExternalIncome } from "@/app/actions/admin";
import { TreasuryCharts } from "@/components/admin/treasury/treasury-charts";
import { AccountingPaymentForm } from "@/components/admin/accounting/accounting-payment-form";
import { EntityForm } from "@/components/admin/entity-form";
import { SelectField, TextField } from "@/components/admin/fields";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "الخزينة" };

type TreasuryReport = {
  current_rate: number;
  opening_date: string;
  has_opening_balance: boolean;
  sales_lyd: number;
  delivered_sales_lyd: number;
  external_income_lyd: number;
  salary_expenses_lyd: number;
  operating_expenses_lyd: number;
  salary_paid_lyd: number;
  expense_paid_lyd: number;
  supplier_paid_lyd: number;
  supplier_due_lyd: number;
  expense_due_lyd: number;
  opening_cash_lyd: number;
  opening_bank_lyd: number;
  receivables_lyd: number;
  opening_supplier_payables_lyd: number;
  other_liabilities_lyd: number;
  cash_balance_lyd: number;
  inventory_cost_lyd: number;
  inventory_retail_lyd: number;
  total_assets_lyd: number;
  total_liabilities_lyd: number;
  net_assets_lyd: number;
};

type ExternalIncome = {
  id: number;
  category: string;
  description: string;
  amount_original: number;
  currency: string;
  amount_lyd: number;
  exchange_rate_lyd: number;
  received_on: string;
  payment_method: string;
  bank_name: string | null;
  created_at: string;
};

type TreasuryBalances = {
  cash_balance_lyd: number;
  bank_balance_lyd: number;
};

type TreasuryEntry = {
  id: string;
  date: string;
  type: string;
  description: string;
  amountOriginal: number;
  currency: string;
  rate: number;
  amountLyd: number;
  method: string;
  bankName: string;
  notes: string;
};

type TreasuryPeriodReport = {
  estimated_sales_collected: number;
  supplier_payments: number;
  expense_payments: number;
};

type TreasuryReceipt = {
  id: string;
  invoice_ref: string | null;
  supplier_id: number;
  received_on: string;
  goods_cost_usd: number | null;
  shipping_cost_usd: number | null;
  customs_cost_usd: number | null;
  total_cost_lyd: number;
  total_cost_usd: number | null;
  exchange_rate: number | null;
  paid_before_system_lyd: number;
  paid_before_system_note: string | null;
};

const usd = (value: number, rate: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 })
    .format(rate > 0 ? value / rate : 0);
const originalUsd = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
const num = (value: unknown) => Number(value ?? 0);
const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());

function lastSixMonthRanges(today: string) {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const startDate = new Date(Date.UTC(year, month - 1 + index - 5, 1));
    const nextMonth = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 1));
    const endDate = new Date(nextMonth.getTime() - 86400000);
    return {
      from: startDate.toISOString().slice(0, 10),
      to: index === 5 ? today : endDate.toISOString().slice(0, 10),
      label: new Intl.DateTimeFormat("ar-LY", { month: "short", year: "2-digit", timeZone: "UTC" }).format(startDate),
    };
  });
}

async function loadExternalIncomeForChart(
  supabase: Awaited<ReturnType<typeof createClient>>,
  from: string,
  to: string,
) {
  const rows: { amount_lyd: number; received_on: string; id: number }[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("accounting_external_income")
      .select("id,amount_lyd,received_on")
      .gte("received_on", from)
      .lte("received_on", to)
      .order("received_on", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) return { rows, error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < pageSize) return { rows, error: null };
  }
}

function DualAmount({ value, rate, prominent = false }: { value: number; rate: number; prominent?: boolean }) {
  return (
    <div className="text-end">
      <p className={`num ${prominent ? "text-2xl font-bold tracking-tight sm:text-3xl" : "font-semibold"}`}>{formatPrice(value)}</p>
      <p className="num mt-1 text-xs text-muted" dir="ltr">{usd(value, rate)}</p>
    </div>
  );
}

function LedgerLine({
  label, value, rate, icon: Icon, note, tone,
}: {
  label: string;
  value: number;
  rate: number;
  icon?: typeof Wallet;
  note?: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/70 py-3 last:border-b-0">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-primary-strong"><Icon size={16} aria-hidden /></span>}
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {note && <p className="mt-0.5 text-xs leading-5 text-muted">{note}</p>}
        </div>
      </div>
      <div className={tone === "positive" ? "text-success" : tone === "negative" ? "text-warning" : ""}>
        <DualAmount value={value} rate={rate} />
      </div>
    </div>
  );
}

function TreasuryEntriesTable({ entries }: { entries: TreasuryEntry[] }) {
  if (!entries.length) return <p className="p-4 text-sm text-muted">لا توجد حركات في هذا القسم ضمن أحدث السجلات.</p>;
  return (
    <Table>
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>نوع الحركة</th>
          <th>البيان</th>
          <th>المبلغ الأصلي</th>
          <th>المكافئ بالدينار</th>
          <th>طريقة الدفع</th>
          <th>المصرف</th>
          <th>ملاحظات</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td className="whitespace-nowrap">{formatDate(entry.date)}</td>
            <td className={entry.type === "قبض" ? "text-success" : "text-warning"}>{entry.type}</td>
            <td className="font-medium">{entry.description}</td>
            <td className="num whitespace-nowrap">{entry.currency === "USD" ? originalUsd(entry.amountOriginal) : formatPrice(entry.amountOriginal)}</td>
            <td className="num whitespace-nowrap"><p className="font-semibold">{formatPrice(entry.amountLyd)}</p><p className="text-xs text-muted">سعر التحويل {entry.rate}</p></td>
            <td>{paymentLabel(entry.method)}</td>
            <td>{entry.bankName || "—"}</td>
            <td>{entry.notes || "—"}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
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

export default async function TreasuryPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const ranges = lastSixMonthRanges(today);
  const [reportResponse, balancesResponse, incomeResponse, periodResponses, externalIncomeForChart, receiptsResponse, expensePaymentsResponse] = await Promise.all([
    supabase.rpc("admin_treasury_report"),
    supabase.rpc("admin_treasury_method_balances"),
    supabase.from("accounting_external_income").select("*").order("received_on", { ascending: false }).order("created_at", { ascending: false }).limit(40),
    Promise.all(ranges.map((range) => supabase.rpc("admin_accounting_report", { p_from: range.from, p_to: range.to }))),
    loadExternalIncomeForChart(supabase, ranges[0].from, today),
    supabase.from("inventory_receipts").select("id,invoice_ref,supplier_id,received_on,goods_cost_usd,shipping_cost_usd,customs_cost_usd,total_cost_lyd,total_cost_usd,exchange_rate,paid_before_system_lyd,paid_before_system_note").order("received_on", { ascending: false }).limit(100),
    supabase.from("accounting_expense_payments").select("id,expense_id,amount_lyd,paid_on,payment_method,bank_name,notes").order("paid_on", { ascending: false }).order("id", { ascending: false }).limit(40),
  ]);
  const rawReport = reportResponse.data as unknown;
  const report = (Array.isArray(rawReport) ? rawReport[0] : rawReport) as TreasuryReport | null;
  const balancesRaw = balancesResponse.data as unknown;
  const balances = (Array.isArray(balancesRaw) ? balancesRaw[0] : balancesRaw) as TreasuryBalances | null;
  const reportError = reportResponse.error;
  const income = (incomeResponse.data ?? []) as ExternalIncome[];
  const receipts = (receiptsResponse.data ?? []) as TreasuryReceipt[];
  const expensePayments = expensePaymentsResponse.data ?? [];
  const [supplierPaymentsResponse, suppliersResponse, expensesResponse] = await Promise.all([
    receipts.length
      ? supabase.from("supplier_payments").select("id,receipt_id,amount_lyd,amount_usd,exchange_rate,paid_on,payment_method,bank_name,notes").in("receipt_id", receipts.map((receipt) => receipt.id)).order("paid_on", { ascending: false }).order("id", { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("accounting_suppliers").select("id,name"),
    expensePayments.length
      ? supabase.from("accounting_expenses").select("id,category,description,currency,exchange_rate_lyd").in("id", [...new Set(expensePayments.map((payment) => payment.expense_id))])
      : Promise.resolve({ data: [], error: null }),
  ]);
  const supplierPaidByReceipt = new Map<string, number>();
  for (const payment of supplierPaymentsResponse.data ?? []) {
    supplierPaidByReceipt.set(payment.receipt_id, (supplierPaidByReceipt.get(payment.receipt_id) ?? 0) + Number(payment.amount_lyd));
  }
  const unpaidReceipts = receipts.filter((receipt) => Number(receipt.total_cost_lyd) > Number(receipt.paid_before_system_lyd ?? 0) + (supplierPaidByReceipt.get(receipt.id) ?? 0));
  const supplierNames = new Map((suppliersResponse.data ?? []).map((supplier) => [supplier.id, supplier.name]));
  const expenses = new Map((expensesResponse.data ?? []).map((expense) => [expense.id, expense]));
  const recordsError = receiptsResponse.error ?? expensePaymentsResponse.error ?? supplierPaymentsResponse.error ?? suppliersResponse.error ?? expensesResponse.error;
  const receiptById = new Map(receipts.map((receipt) => [receipt.id, receipt]));
  const treasuryEntries = [
    ...income.map((row) => ({
      id: `in-${row.id}`,
      date: row.received_on,
      type: "قبض",
      description: `${row.category} · ${row.description}`,
      amountOriginal: Number(row.amount_original),
      currency: row.currency,
      rate: Number(row.exchange_rate_lyd),
      amountLyd: Number(row.amount_lyd),
      method: row.payment_method,
      bankName: row.bank_name ?? "",
      notes: "",
    })),
    ...expensePayments.map((payment) => {
      const expense = expenses.get(payment.expense_id);
      return {
        id: `out-${payment.id}`,
        date: payment.paid_on,
        type: "صرف",
        description: `${expense?.category ?? "مصروف"} · ${expense?.description ?? ""}`,
        amountOriginal: expense?.currency === "USD" && Number(expense.exchange_rate_lyd) > 0
          ? Number(payment.amount_lyd) / Number(expense.exchange_rate_lyd)
          : Number(payment.amount_lyd),
        currency: expense?.currency ?? "LYD",
        rate: Number(expense?.exchange_rate_lyd ?? 1),
        amountLyd: Number(payment.amount_lyd),
        method: payment.payment_method,
        bankName: payment.bank_name ?? "",
        notes: payment.notes ?? "",
      };
    }),
    ...(supplierPaymentsResponse.data ?? []).map((payment) => {
      const receipt = receiptById.get(payment.receipt_id);
      const receiptRate = Number(receipt?.exchange_rate ?? (
        Number(receipt?.total_cost_usd) > 0
          ? Number(receipt?.total_cost_lyd) / Number(receipt?.total_cost_usd)
          : 0
      ));
      const fxDifference = payment.amount_usd !== null && payment.exchange_rate !== null && receiptRate > 0
        ? Number(payment.amount_lyd) - Number(payment.amount_usd) * receiptRate
        : null;
      const fxNote = fxDifference === null || Math.abs(fxDifference) < 0.5
        ? ""
        : `${fxDifference > 0 ? "خسارة صرف" : "ربح صرف"} ${formatPrice(Math.abs(fxDifference))}`;
      return {
        id: `supplier-${payment.id}`,
        date: payment.paid_on,
        type: "صرف مورد",
        description: `${supplierNames.get(receipt?.supplier_id ?? -1) ?? "مورد"} · ${receipt?.invoice_ref ?? payment.receipt_id}`,
        amountOriginal: payment.amount_usd === null ? Number(payment.amount_lyd) : Number(payment.amount_usd),
        currency: payment.amount_usd === null ? "LYD" : "USD",
        rate: payment.exchange_rate === null ? 1 : Number(payment.exchange_rate),
        amountLyd: Number(payment.amount_lyd),
        method: payment.payment_method,
        bankName: payment.bank_name ?? "",
        notes: [payment.notes, fxNote].filter(Boolean).join(" · "),
      };
    }),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const cashEntries = treasuryEntries.filter((entry) => entry.method === "cash");
  const bankEntries = treasuryEntries.filter((entry) => entry.method !== "cash");
  const incomeError = incomeResponse.error;
  const balancesError = balancesResponse.error;
  const rate = num(report?.current_rate);
  const chartError = periodResponses.find((response) => response.error)?.error ?? externalIncomeForChart.error;
  const externalIncomeByMonth = new Map<string, number>();
  for (const row of externalIncomeForChart.rows) {
    const month = row.received_on.slice(0, 7);
    externalIncomeByMonth.set(month, (externalIncomeByMonth.get(month) ?? 0) + Number(row.amount_lyd));
  }
  const monthlyFlow = periodResponses.map((response, index) => {
    const period = response.data as unknown as TreasuryPeriodReport | null;
    const divisor = rate > 0 ? rate : 1;
    return {
      label: ranges[index].label,
      salesUsd: num(period?.estimated_sales_collected) / divisor,
      externalIncomeUsd: (externalIncomeByMonth.get(ranges[index].from.slice(0, 7)) ?? 0) / divisor,
      paidOutUsd: (num(period?.supplier_payments) + num(period?.expense_payments)) / divisor,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="الخزينة"
        description="صورة مالية عملية للنقد والمبيعات والمخزون والالتزامات المسجلة."
      />

      {reportError && (
        <Panel title="تعذر تحميل تقرير الخزنة">
          <div className="p-4">
            <p className="text-sm text-danger" role="alert">{reportError.message}</p>
            <p className="mt-2 text-xs text-muted">حدّث الصفحة بعد التحقق من اتصال قاعدة البيانات وصلاحيات التقرير.</p>
          </div>
        </Panel>
      )}

      {!reportError && !report && (
        <Panel title="تقرير الخزنة غير متاح">
          <p className="p-4 text-sm text-danger" role="alert">لم تُرجع قاعدة البيانات ملخصاً للخزنة. أعد تحميل الصفحة أو تحقق من إعدادات المحاسبة.</p>
        </Panel>
      )}

      {report && chartError && (
        <Panel title="تعذر تحميل الرسوم البيانية">
          <p className="p-4 text-sm text-danger" role="alert">{chartError.message}</p>
        </Panel>
      )}

      {!reportError && report && (
        <>
          <section className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="grid gap-0 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="relative overflow-hidden bg-primary px-5 py-6 text-primary-foreground sm:px-7 sm:py-8">
                <div className="absolute -left-12 -top-16 size-56 rounded-full border border-current/10" aria-hidden />
                <div className="absolute -left-1 top-7 size-28 rounded-full border border-current/10" aria-hidden />
                <div className="relative flex items-center gap-3 text-sm font-medium text-primary-foreground/75">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary-foreground/10"><Wallet size={18} aria-hidden /></span>
                  الرصيد التقديري للخزنة
                </div>
                <div className="relative mt-5">
                  <p className="num text-3xl font-bold tracking-tight sm:text-4xl">{formatPrice(num(report.cash_balance_lyd))}</p>
                  <p className="num mt-2 text-sm text-primary-foreground/70" dir="ltr">{usd(num(report.cash_balance_lyd), rate)}</p>
                </div>
                <p className="relative mt-5 max-w-xl text-xs leading-6 text-primary-foreground/75">
                  تقدير التحصيل من الطلبات يعتمد على الطلبات المسلّمة كبديل للتحصيل الفعلي؛ راجع الرصيد ميدانياً قبل التسوية.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-px bg-border">
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-xs text-muted"><Landmark size={15} aria-hidden /> الرصيد النقدي الحالي</div>
                  <DualAmount value={num(balances?.cash_balance_lyd)} rate={rate} />
                </div>
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-xs text-muted"><BriefcaseBusiness size={15} aria-hidden /> رصيد التحويلات المصرفية</div>
                  <DualAmount value={num(balances?.bank_balance_lyd)} rate={rate} />
                </div>
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-xs text-muted"><Scale size={15} aria-hidden /> إجمالي الأصول</div>
                  <DualAmount value={num(report.total_assets_lyd)} rate={rate} />
                </div>
                <div className="bg-surface p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-xs text-muted"><CircleDollarSign size={15} aria-hidden /> صافي الأصول</div>
                  <DualAmount value={num(report.net_assets_lyd)} rate={rate} />
                </div>
              </div>
            </div>
          </section>

          {balancesError && (
            <Panel title="تعذر فصل النقد والتحويلات">
              <p className="p-4 text-sm text-danger" role="alert">{balancesError.message}</p>
            </Panel>
          )}

          {!report.has_opening_balance && (
            <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm leading-6 text-warning" role="status">
              لا توجد أرصدة افتتاحية. يبدأ الرصيد من دون مبلغ افتتاحي، ويُحدّث بإيصالات القبض والصرف وسداد فواتير الشحنات.
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="المبيعات المسجلة" value={formatPrice(num(report.sales_lyd))} hint={`المسلّم: ${formatPrice(num(report.delivered_sales_lyd))} · أساس تقدير التحصيل`} />
            <StatCard label="مدخولات خارجية" value={formatPrice(num(report.external_income_lyd))} hint={usd(num(report.external_income_lyd), rate)} />
            <StatCard label="قيمة المخزون بالتكلفة" value={formatPrice(num(report.inventory_cost_lyd))} hint="التكلفة المسجلة للبضاعة المتاحة" />
            <StatCard label="قيمة المخزون بسعر البيع" value={formatPrice(num(report.inventory_retail_lyd))} hint="قيمة البيع الحالية للمخزون المتاح" />
          </div>

          <Panel title="تفصيل الأصول والخزينة">
            <div className="px-4 py-1">
              <LedgerLine label="الرصيد النقدي الحالي" value={num(balances?.cash_balance_lyd)} rate={rate} icon={Landmark} />
              <LedgerLine label="الرصيد المصرفي الحالي" value={num(balances?.bank_balance_lyd)} rate={rate} icon={BriefcaseBusiness} />
              <LedgerLine label="قيمة البضائع بالتكلفة" value={num(report.inventory_cost_lyd)} rate={rate} icon={Package} note="هذه القيمة تدخل في إجمالي الأصول." />
              <LedgerLine label="الذمم المدينة" value={num(report.receivables_lyd)} rate={rate} />
              <LedgerLine label="إجمالي الأصول" value={num(report.total_assets_lyd)} rate={rate} tone="positive" />
              <LedgerLine label="إجمالي الالتزامات" value={num(report.total_liabilities_lyd)} rate={rate} tone="negative" />
              <LedgerLine label="صافي الأصول" value={num(report.net_assets_lyd)} rate={rate} tone={num(report.net_assets_lyd) >= 0 ? "positive" : "negative"} />
            </div>
            <p className="border-t border-border px-4 py-3 text-xs leading-5 text-muted">
              قيمة البضائع بسعر البيع الحالي {formatPrice(num(report.inventory_retail_lyd))} هي قيمة متوقعة قبل بيع المخزون، وليست ربحاً محققاً ولا تُضاف إلى إجمالي الأصول.
              تقدير النقد المحصّل من الطلبات المسلّمة موزع حسب طريقة الدفع، ولا يُعد مطابقة فعلية لكشف المصرف.
            </p>
          </Panel>

          {!chartError && rate > 0 && (
            <TreasuryCharts
              months={monthlyFlow}
              inventoryCostUsd={num(report.inventory_cost_lyd) / rate}
              inventoryRetailUsd={num(report.inventory_retail_lyd) / rate}
              currentRate={rate}
            />
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="المبيعات والتحصيل">
              <div className="px-4 py-1">
                <LedgerLine label="إجمالي المبيعات" value={num(report.sales_lyd)} rate={rate} icon={ArrowUpRight} tone="positive" />
                <LedgerLine label="طلبات مسلّمة" value={num(report.delivered_sales_lyd)} rate={rate} icon={ArrowDownLeft} note="تُستخدم كوكيل تقديري للتحصيل النقدي، وليست سجل قبض فعلياً." />
              </div>
              <p className="border-t border-border px-4 py-3 text-xs leading-5 text-muted">تقدير المبيعات المحصّلة مبني على قيمة الطلبات المسلّمة. قد يختلف عن النقد المقبوض فعلياً.</p>
            </Panel>
            <Panel title="المخزون والأصول">
              <div className="px-4 py-1">
                <LedgerLine label="المخزون بالتكلفة" value={num(report.inventory_cost_lyd)} rate={rate} icon={Package} note="قيمة التكلفة المسجلة" />
                <LedgerLine label="المخزون بسعر البيع الحالي" value={num(report.inventory_retail_lyd)} rate={rate} icon={CircleDollarSign} note="قيمة البيع الحالية، وليست ربحاً محققاً" />
                <LedgerLine label="الذمم المدينة" value={num(report.receivables_lyd)} rate={rate} />
                <LedgerLine label="إجمالي الأصول" value={num(report.total_assets_lyd)} rate={rate} tone="positive" />
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="إيصال قبض">
              <div className="px-4 py-1">
                <LedgerLine label="إجمالي المقبوضات الخارجية" value={num(report.external_income_lyd)} rate={rate} icon={ArrowDownLeft} tone="positive" />
              </div>
              <div className="border-t border-border p-4">
                <h3 className="mb-3 text-sm font-semibold">تسجيل إيصال قبض</h3>
                <EntityForm action={saveTreasuryExternalIncome} submitLabel="حفظ إيصال القبض" resetOnSuccess>
                  <TextField prefix="treasury-income" name="category" label="التصنيف" />
                  <TextField prefix="treasury-income" name="description" label="البيان" />
                  <TextField prefix="treasury-income" name="amount" label="المبلغ" type="number" step="0.01" ltr />
                  <SelectField prefix="treasury-income" name="currency" label="العملة" defaultValue="LYD">
                    <option value="LYD">دينار ليبي · LYD</option>
                    <option value="USD">دولار أمريكي · USD</option>
                  </SelectField>
                  <TextField prefix="treasury-income" name="receivedOn" label="تاريخ الاستلام" type="date" defaultValue={todayInTripoli()} />
                  <SelectField prefix="treasury-income" name="paymentMethod" label="طريقة الاستلام" defaultValue="cash">
                    <option value="cash">نقداً</option>
                    <option value="bank_transfer">تحويل مصرفي</option>
                  </SelectField>
                  <TextField prefix="treasury-income" name="bankName" label="اسم المصرف" hint="اكتبه عند اختيار التحويل المصرفي، واتركه فارغاً عند الاستلام النقدي." />
                </EntityForm>
              </div>
            </Panel>

            <Panel title="إيصال صرف">
              <div className="px-4 py-1">
                <LedgerLine label="إجمالي المصروفات المدفوعة" value={num(report.expense_paid_lyd)} rate={rate} icon={ArrowUpRight} />
              </div>
              <div className="border-t border-border p-4">
                <h3 className="mb-3 text-sm font-semibold">تسجيل إيصال صرف</h3>
                <EntityForm action={saveTreasuryCashOut} submitLabel="حفظ إيصال الصرف" resetOnSuccess>
                  <TextField prefix="treasury-cash-out" name="category" label="التصنيف" />
                  <TextField prefix="treasury-cash-out" name="description" label="البيان" />
                  <TextField prefix="treasury-cash-out" name="amount" label="المبلغ المصروف" type="number" step="0.01" ltr />
                  <SelectField prefix="treasury-cash-out" name="currency" label="العملة" defaultValue="LYD">
                    <option value="LYD">دينار ليبي · LYD</option>
                    <option value="USD">دولار أمريكي · USD</option>
                  </SelectField>
                  <TextField prefix="treasury-cash-out" name="paidOn" label="تاريخ الصرف" type="date" defaultValue={today} />
                  <SelectField prefix="treasury-cash-out" name="paymentMethod" label="طريقة الصرف" defaultValue="cash">
                    <option value="cash">نقداً</option>
                    <option value="bank_transfer">تحويل مصرفي</option>
                  </SelectField>
                  <TextField prefix="treasury-cash-out" name="bankName" label="اسم المصرف" hint="اكتبه عند اختيار التحويل المصرفي، واتركه فارغاً عند الصرف النقدي." />
                  <TextField prefix="treasury-cash-out" name="notes" label="ملاحظات" />
                </EntityForm>
              </div>
            </Panel>
          </div>

          <Panel title="سداد فواتير الشحنات من الخزينة">
            {recordsError ? (
              <p className="p-4 text-sm text-danger" role="alert">تعذر تحميل فواتير الموردين: {recordsError.message}</p>
            ) : unpaidReceipts.length ? (
              <Table>
                <thead><tr><th>الفاتورة والمورد</th><th>تاريخ الاستلام</th><th>قيمة الفاتورة</th><th>المتبقي</th><th>إيصال الصرف</th></tr></thead>
                <tbody>
                  {unpaidReceipts.map((receipt) => {
                    const paidBefore = Number(receipt.paid_before_system_lyd ?? 0);
                    const paid = paidBefore + (supplierPaidByReceipt.get(receipt.id) ?? 0);
                    const due = Math.max(0, Number(receipt.total_cost_lyd) - paid);
                    const receiptPayments = (supplierPaymentsResponse.data ?? []).filter((payment) => payment.receipt_id === receipt.id);
                    const paidUsdEquivalent = receiptPayments.reduce((sum, payment) => {
                      if (payment.amount_usd !== null) return sum + Number(payment.amount_usd);
                      const paymentRate = Number(payment.exchange_rate ?? receipt.exchange_rate ?? rate);
                      return sum + (paymentRate > 0 ? Number(payment.amount_lyd) / paymentRate : 0);
                    }, 0);
                    const prepaidUsdEquivalent = paidBefore > 0
                      ? Number(receipt.goods_cost_usd ?? 0) + Number(receipt.customs_cost_usd ?? 0)
                      : 0;
                    const originalUsdDue = receipt.total_cost_usd === null
                      ? 0
                      : Math.max(0, Number(receipt.total_cost_usd) - prepaidUsdEquivalent - paidUsdEquivalent);
                    const maxUsdByBalance = rate > 0 ? Math.floor(((due + 0.499) / rate) * 100) / 100 : 0;
                    const remainingUsd = originalUsdDue > 0
                      ? Math.min(maxUsdByBalance, Math.round(originalUsdDue * 100) / 100)
                      : maxUsdByBalance;
                    return (
                      <tr key={receipt.id}>
                        <td>
                          <p className="font-semibold">{receipt.invoice_ref || receipt.id.slice(0, 8)}</p>
                          <p className="text-xs text-muted">{supplierNames.get(receipt.supplier_id) ?? "مورد غير معروف"}</p>
                          {paidBefore > 0 && <p className="mt-1 text-xs text-success">مسدد قبل النظام: {formatPrice(paidBefore)}{receipt.paid_before_system_note ? ` · ${receipt.paid_before_system_note}` : ""}</p>}
                        </td>
                        <td>{formatDate(receipt.received_on)}</td>
                        <td className="num">
                          {receipt.total_cost_usd !== null ? originalUsd(Number(receipt.total_cost_usd)) : formatPrice(Number(receipt.total_cost_lyd))}
                          <span className="block text-xs text-muted">{formatPrice(Number(receipt.total_cost_lyd))}</span>
                        </td>
                        <td className="num font-semibold text-warning">{formatPrice(due)}<span className="block text-xs font-normal text-muted">{usd(due, rate)}</span></td>
                        <td>
                          <AccountingPaymentForm
                            action={recordSupplierPayment}
                            idName="receiptId"
                            recordId={receipt.id}
                            defaultDate={today}
                            remainingUsd={remainingUsd}
                            remainingLyd={due}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : <p className="p-4 text-sm text-muted">لا توجد فواتير شحنات مسجلة.</p>}
          </Panel>

        </>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="الحركات النقدية" actions={<span className="text-xs text-muted">{cashEntries.length} من أحدث الحركات</span>}>
          {incomeError || recordsError ? (
            <p className="p-4 text-sm text-danger" role="alert">تعذر تحميل سجل الحركات: {(incomeError ?? recordsError)?.message}</p>
          ) : <TreasuryEntriesTable entries={cashEntries} />}
        </Panel>
        <Panel title="التحويلات المصرفية" actions={<span className="text-xs text-muted">{bankEntries.length} من أحدث الحركات</span>}>
          {incomeError || recordsError ? (
            <p className="p-4 text-sm text-danger" role="alert">تعذر تحميل سجل الحركات: {(incomeError ?? recordsError)?.message}</p>
          ) : <TreasuryEntriesTable entries={bankEntries} />}
        </Panel>
      </div>

      <Panel title="تصدير كشف الخزينة">
        <form action="/api/admin/treasury/export" method="get" className="flex flex-wrap items-end gap-3 p-4">
          <Field label="من تاريخ" htmlFor="treasury-export-from">
            <Input id="treasury-export-from" name="from" type="date" defaultValue={`${today.slice(0, 7)}-01`} required dir="ltr" />
          </Field>
          <Field label="إلى تاريخ" htmlFor="treasury-export-to">
            <Input id="treasury-export-to" name="to" type="date" defaultValue={today} required dir="ltr" />
          </Field>
          <Button type="submit">تنزيل كشف CSV</Button>
          <p className="w-full text-xs text-muted">
            يتضمن القبض الخارجي ودفعات الموردين والمصروفات المدفوعة، مع العملة الأصلية وسعر الصرف والمكافئ بالدينار.
          </p>
        </form>
      </Panel>

      <div className="rounded-xl border border-border bg-surface-2/60 px-4 py-3 text-xs leading-6 text-muted">
        <p className="font-semibold text-foreground">ملاحظة تحويل العملات</p>
        <p>تُعرض مكافئات الدولار في ملخص اليوم باستخدام سعر الصرف الحالي {rate > 0 ? `(${rate} د.ل لكل دولار)` : ""}؛ لذلك قد تتغير المكافئات التاريخية بالدولار مع تغيّر السعر. القيود الأصلية تحتفظ بعملة ومبلغ وسعر التحويل المسجل عند الإدخال.</p>
        {report?.opening_date && report.has_opening_balance && <p className="mt-1">تاريخ الأرصدة الافتتاحية: {formatDate(report.opening_date)}</p>}
      </div>
    </div>
  );
}
