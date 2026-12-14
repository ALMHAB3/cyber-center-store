import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ReceiptText, Truck, Wallet } from "lucide-react";
import { saveAccountingOpeningBalances } from "@/app/actions/admin";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { AdminPageHeader, Panel, StatCard } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "المحاسبة والزكاة" };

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

const modules = [
  { href: "/admin/accounting/purchases", title: "الموردون والشحنات", description: "فواتير الشراء، تكلفة الوصول، المخزون، وأرصدة الموردين.", icon: Truck },
  { href: "/admin/accounting/expenses", title: "المصاريف والرواتب", description: "مصروفات التشغيل، رواتب الإدارة، وجدولة الدفعات الشهرية.", icon: ReceiptText },
  { href: "/admin/accounting/zakat", title: "تقدير زكاة المال", description: "تقدير النصاب والحول والأصول والالتزامات المسجلة.", icon: Wallet },
];

export default async function AccountingPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const from = `${today.slice(0, 7)}-01`;
  const [{ data: reportData, error: reportError }, { data: opening, error: openingError }] = await Promise.all([
    supabase.rpc("admin_accounting_report", { p_from: from, p_to: today }),
    supabase.from("accounting_opening_balances").select("*").eq("id", 1).maybeSingle(),
  ]);
  const report = reportData as unknown as AccountingReport | null;

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="المحاسبة والزكاة"
        description="ملخص مالي شهري للمبيعات والتكلفة والمصروفات والمخزون والالتزامات المسجلة."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="صافي المبيعات هذا الشهر" value={formatPrice(Number(report?.sales ?? 0))} hint={`${Number(report?.orders ?? 0)} طلب غير ملغى`} />
        <StatCard label="صافي الربح بعد المصاريف" value={formatPrice(Number(report?.net_profit ?? 0))} tone={Number(report?.net_profit ?? 0) >= 0 ? "success" : "danger"} hint="بعد تكلفة البضائع والمصروفات المسجلة" />
        <StatCard label="قيمة المخزون الحالية" value={formatPrice(Number(report?.inventory_value_current ?? 0))} hint="محسوبة بتكلفة البضاعة المسجلة" />
        <StatCard label="التدفق النقدي التقديري" value={formatPrice(Number(report?.estimated_net_cash_flow ?? 0))} hint="تقدير بحسب الطلبات المسلّمة والدفعات المسجلة" />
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

      <Panel title="نتائج الشهر">
        <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["تكلفة البضائع المباعة", report?.cost_of_goods],
            ["إجمالي الربح قبل المصروفات", report?.gross_profit],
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

      <div className="grid gap-4 lg:grid-cols-3">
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
        <LinkButton href="/admin/accounting/expenses" variant="outline" size="sm"><ArrowUpFromLine size={16} aria-hidden /> تسجيل مصروف</LinkButton>
        <LinkButton href="/admin/accounting/zakat" variant="outline" size="sm"><Boxes size={16} aria-hidden /> تقدير الزكاة</LinkButton>
      </div>
    </div>
  );
}
