import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, BriefcaseBusiness, Coins, ReceiptText, Truck } from "lucide-react";
import { saveAccountingOpeningBalances } from "@/app/actions/admin";
import { MonthlyFinanceCharts } from "@/components/admin/accounting/monthly-finance-charts";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { AdminPageHeader, Panel, StatCard } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "المحاسبة" };

type AccountingReport = {
  sales: number;
  cost_of_goods: number;
  gross_profit: number;
  orders: number;
  purchases: number;
  expenses: number;
  salaries: number;
  operating_expenses: number;
  net_profit: number;
  supplier_payments: number;
  expense_payments: number;
  estimated_sales_collected: number;
  estimated_cash_out: number;
  estimated_net_cash_flow: number;
  inventory_value_current: number;
  supplier_payables_current: number;
  unpaid_expenses_current: number;
};

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
const formatUsd = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
}).format(value);

function lastSixMonthRanges(today: string) {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const startDate = new Date(Date.UTC(year, month - 1 + index - 5, 1));
    const nextMonth = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 1));
    const endDate = new Date(nextMonth.getTime() - 86400000);
    const from = startDate.toISOString().slice(0, 10);
    const to = index === 5 ? today : endDate.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat("ar-LY", { month: "short", year: "2-digit", timeZone: "UTC" }).format(startDate);
    return { from, to, label };
  });
}

const modules = [
  { href: "/admin/accounting/purchases", title: "الموردون والشحنات", description: "فواتير الشراء، تكلفة الوصول، المخزون، وأرصدة الموردين.", icon: Truck },
  { href: "/admin/accounting/expenses", title: "مصروفات التشغيل", description: "تسجيل المصروفات بالدينار أو الدولار وجدولة المتكرر منها.", icon: ReceiptText },
  { href: "/admin/accounting/salaries", title: "رواتب الإدارة", description: "تسجيل الراتب وجدولته تلقائياً في أول كل شهر.", icon: BriefcaseBusiness },
  { href: "/admin/treasury", title: "الخزنة", description: "النقد التقديري، المبيعات، المدخولات الخارجية، المخزون والالتزامات.", icon: Coins },
];

export default async function AccountingPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const ranges = lastSixMonthRanges(today);
  const [openingResult, settingsResult, reports] = await Promise.all([
    supabase.from("accounting_opening_balances").select("*").eq("id", 1).maybeSingle(),
    supabase.from("store_settings").select("usd_to_lyd").eq("id", 1).single(),
    Promise.all(ranges.map((range) => supabase.rpc("admin_accounting_report", { p_from: range.from, p_to: range.to }))),
  ]);
  const opening = openingResult.data;
  const currentRate = Number(settingsResult.data?.usd_to_lyd ?? 0);
  const report = reports[5]?.data as unknown as AccountingReport | null;
  const reportError = reports.find((result) => result.error)?.error ?? settingsResult.error;
  const openingError = openingResult.error;
  const chartMonths = reports.map((result, index) => {
    const month = result.data as unknown as AccountingReport | null;
    const divisor = currentRate > 0 ? currentRate : 1;
    return {
      label: ranges[index].label,
      salesUsd: Number(month?.sales ?? 0) / divisor,
      costUsd: Number(month?.cost_of_goods ?? 0) / divisor,
      expensesUsd: Number(month?.expenses ?? 0) / divisor,
      profitUsd: Number(month?.net_profit ?? 0) / divisor,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="المحاسبة"
        description="ملخص مالي شهري للمبيعات والتكلفة والمصروفات والمخزون والالتزامات المسجلة. تظهر الأرباح بالدولار بسعر الصرف الحالي."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="صافي المبيعات هذا الشهر" value={reportError ? "—" : formatPrice(Number(report?.sales ?? 0))} hint={reportError ? "تعذر تحميل البيانات" : `${Number(report?.orders ?? 0)} طلب غير ملغى`} />
        <StatCard
          label="صافي الربح بعد المصاريف · USD"
          value={reportError ? "—" : formatUsd(currentRate > 0 ? Number(report?.net_profit ?? 0) / currentRate : 0)}
          tone={!reportError && Number(report?.net_profit ?? 0) < 0 ? "danger" : "success"}
          hint={reportError ? "تعذر تحميل البيانات" : currentRate > 0 ? `${formatPrice(Number(report?.net_profit ?? 0))} ÷ ${currentRate} د.ل لكل دولار` : "سعر الصرف غير مضبوط"}
        />
        <StatCard label="قيمة المخزون الحالية" value={reportError ? "—" : formatPrice(Number(report?.inventory_value_current ?? 0))} hint={reportError ? "تعذر تحميل البيانات" : "محسوبة بتكلفة البضاعة المسجلة"} />
        <StatCard label="التدفق النقدي التقديري" value={reportError ? "—" : formatPrice(Number(report?.estimated_net_cash_flow ?? 0))} hint={reportError ? "تعذر تحميل البيانات" : "تقدير بحسب الطلبات المسلّمة والدفعات المسجلة"} />
      </div>

      {reportError && (
        <Panel title="تعذر تحميل ملخص الشهر">
          <p className="p-4 text-sm text-danger" role="alert">{reportError.message}</p>
        </Panel>
      )}
      {openingError && (
        <Panel title="تعذر تحميل الأرصدة الافتتاحية">
          <p className="p-4 text-sm text-danger" role="alert">{openingError.message}</p>
        </Panel>
      )}

      {!reportError && currentRate > 0 && <MonthlyFinanceCharts months={chartMonths} currentRate={currentRate} />}

      <Panel title="نتائج الشهر">
        <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["تكلفة البضائع المباعة", report?.cost_of_goods],
            ["إجمالي الربح قبل المصروفات · د.ل", report?.gross_profit],
            ["المشتريات المستلمة", report?.purchases],
            ["إجمالي المصروفات", report?.expenses],
            ["الرواتب", report?.salaries],
            ["المصاريف التشغيلية", report?.operating_expenses],
            ["المدفوع للموردين", report?.supplier_payments],
            ["المدفوع للمصاريف", report?.expense_payments],
          ].map(([label, value]) => (
            <div key={String(label)} className="bg-surface p-4">
              <p className="text-xs text-muted">{label}</p>
              <p className="num mt-1 font-semibold">{formatPrice(Number(value ?? 0))}</p>
            </div>
          ))}
        </div>
        <p className="px-4 py-3 text-xs leading-6 text-muted">
          صافي الربح = المبيعات − تكلفة المنتجات المباعة − المصاريف المسجلة. التدفق النقدي تقديري لأن تاريخ التسوية النقدية لطلبات المتجر غير مربوط بمزود الدفع.
        </p>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {modules.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="group rounded-2xl border border-border bg-surface p-5 transition hover:border-primary-strong">
            <div className="mb-3 flex size-10 items-center justify-center rounded-xl bg-primary/15 text-primary-strong">
              <Icon size={20} aria-hidden />
            </div>
            <h2 className="font-bold group-hover:text-primary-strong">{title}</h2>
            <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
          </Link>
        ))}
      </div>

      <Panel title="الأرصدة الافتتاحية">
        <div className="p-4">
          <p className="mb-4 text-sm leading-6 text-muted">
            سجّل النقدية والبنك والذمم المدينة ومستحقات الموردين والالتزامات الموجودة عند بدء استخدام النظام. حدّثها عند وجود أرصدة افتتاحية فعلية؛ لا تُدخل قيمة تقديرية غير مؤكدة.
          </p>
          <EntityForm action={saveAccountingOpeningBalances} submitLabel="حفظ الأرصدة">
            <TextField prefix="accounting-opening" name="asOfDate" label="تاريخ الأرصدة" type="date" defaultValue={opening?.as_of_date ?? today} />
            <TextField prefix="accounting-opening" name="cashLyd" label="النقدية بالصندوق · د.ل" type="number" step="1" defaultValue={opening?.cash_lyd ?? 0} ltr />
            <TextField prefix="accounting-opening" name="bankLyd" label="الرصيد المصرفي · د.ل" type="number" step="1" defaultValue={opening?.bank_lyd ?? 0} ltr />
            <TextField prefix="accounting-opening" name="receivablesLyd" label="الذمم المدينة · د.ل" type="number" step="1" defaultValue={opening?.receivables_lyd ?? 0} ltr />
            <TextField prefix="accounting-opening" name="supplierPayablesLyd" label="مستحقات الموردين الافتتاحية · د.ل" type="number" step="1" defaultValue={opening?.supplier_payables_lyd ?? 0} ltr />
            <TextField prefix="accounting-opening" name="otherLiabilitiesLyd" label="التزامات أخرى · د.ل" type="number" step="1" defaultValue={opening?.other_liabilities_lyd ?? 0} ltr />
          </EntityForm>
          {opening?.updated_at && <p className="mt-4 text-xs text-muted">آخر تحديث: {formatDate(opening.updated_at)}</p>}
        </div>
      </Panel>

      <div className="flex flex-wrap gap-2">
        <LinkButton href="/admin/accounting/purchases" variant="outline" size="sm"><ArrowDownToLine size={16} aria-hidden /> تسجيل شحنة</LinkButton>
        <LinkButton href="/admin/accounting/expenses" variant="outline" size="sm"><ArrowUpFromLine size={16} aria-hidden /> تسجيل مصروف تشغيل</LinkButton>
        <LinkButton href="/admin/accounting/salaries" variant="outline" size="sm"><BriefcaseBusiness size={16} aria-hidden /> الرواتب</LinkButton>
      </div>
    </div>
  );
}
