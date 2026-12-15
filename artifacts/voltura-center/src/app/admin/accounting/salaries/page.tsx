import { recordAccountingExpensePayment, saveSalaryExpense, saveSalaryTemplate, updateSalaryTemplate } from "@/app/actions/admin";
import { AccountingPaymentForm } from "@/components/admin/accounting/accounting-payment-form";
import { SalaryEntryForm } from "@/components/admin/accounting/salary-entry-form";
import { SalaryTemplateManager } from "@/components/admin/accounting/salary-template-manager";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "رواتب الإدارة" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
const formatRunDate = (value: string) => new Intl.DateTimeFormat("ar-LY", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Tripoli",
}).format(new Date(value));

export default async function SalariesPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const [
    { data: salaries, error: salaryError },
    { data: templates, error: templateError },
    { data: salaryGenerationStatus, error: generationStatusError },
  ] = await Promise.all([
    supabase.from("accounting_expenses").select("*").eq("expense_type", "salary").order("incurred_on", { ascending: false }).limit(60),
    supabase.from("accounting_expense_templates").select("*").eq("expense_type", "salary").order("is_active", { ascending: false }).order("title"),
    supabase.rpc("get_monthly_salary_generation_status"),
  ]);
  const salaryIds = (salaries ?? []).map((salary) => salary.id);
  const paymentsResponse = salaryIds.length
    ? await supabase.from("accounting_expense_payments").select("expense_id,amount_lyd").in("expense_id", salaryIds)
    : null;
  const payments = paymentsResponse?.data ?? [];
  const loadError = salaryError ?? templateError ?? generationStatusError ?? paymentsResponse?.error;
  const latestRun = salaryGenerationStatus?.[0] ?? null;
  const paidBySalary = new Map<number, number>();
  for (const payment of payments) {
    paidBySalary.set(payment.expense_id, (paidBySalary.get(payment.expense_id) ?? 0) + Number(payment.amount_lyd));
  }
  const total = (salaries ?? []).reduce((sum, salary) => sum + Number(salary.amount_lyd), 0);
  const paid = [...paidBySalary.values()].reduce((sum, amount) => sum + amount, 0);
  const outstanding = (salaries ?? []).reduce(
    (sum, salary) => sum + Math.max(0, Number(salary.amount_lyd) - (paidBySalary.get(salary.id) ?? 0)),
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="رواتب الإدارة"
        description="سجل الرواتب وجدولها الشهري بشكل مستقل عن مصروفات التشغيل."
        actions={<LinkButton href="/admin/accounting/expenses" variant="outline">مصروفات التشغيل</LinkButton>}
      />

      {loadError && (
        <Panel title="تعذر تحميل بيانات الرواتب">
          <p className="p-4 text-sm text-danger" role="alert">{loadError.message}</p>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="الرواتب المسجلة · آخر 60" value={formatPrice(total)} />
        <StatCard label="المدفوع" value={formatPrice(paid)} tone="success" />
        <StatCard label="المتبقي غير المدفوع" value={formatPrice(outstanding)} tone={outstanding > 0 ? "warning" : "success"} />
      </div>

      <Panel title="حالة إنشاء الراتب الشهري">
        {!latestRun ? (
          <div className="p-4 text-sm text-muted" role="status">
            لم تتوفر حالة تشغيل الرواتب المجدول.
          </div>
        ) : latestRun.run_status === "failed" || !latestRun.job_exists ? (
          <div className="p-4 text-sm text-danger" role="alert">
            <p className="font-semibold">
              {latestRun.run_status === "failed" ? "تعذّر آخر تشغيل لجدولة الرواتب." : "جدولة الرواتب غير مفعلة."}
            </p>
            {latestRun.started_at && <p className="mt-1">آخر محاولة: {formatRunDate(latestRun.started_at)}</p>}
            <p className="mt-1">{latestRun.details}</p>
          </div>
        ) : latestRun?.run_status === "succeeded" ? (
          <div className="p-4 text-sm text-success" role="status">
            <p className="font-semibold">آخر تشغيل مجدول اكتمل بنجاح.</p>
            {latestRun.started_at && <p className="mt-1">وقت التشغيل: {formatRunDate(latestRun.started_at)}</p>}
          </div>
        ) : (
          <div className="p-4 text-sm text-muted" role="status">
            <p>{latestRun?.details ?? "لم يُسجل تشغيل مجدول حتى الآن."}</p>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="تسجيل راتب">
          <div className="p-4">
            <SalaryEntryForm action={saveSalaryExpense} mode="single" today={today} />
          </div>
        </Panel>
        <Panel title="جدولة راتب شهري">
          <div className="p-4">
            <SalaryEntryForm action={saveSalaryTemplate} mode="template" today={today} />
          </div>
          {templates?.length ? (
            <SalaryTemplateManager templates={templates} action={updateSalaryTemplate} />
          ) : null}
        </Panel>
      </div>

      <Panel title="الرواتب المسجلة والدفعات">
        {(salaries ?? []).length ? (
          <Table>
            <thead>
              <tr>
                <th>بيان الراتب</th>
                <th>تاريخ الاستحقاق</th>
                <th>المبلغ · د.ل</th>
                <th>المدفوع · د.ل</th>
                <th>المتبقي / تسجيل دفعة</th>
              </tr>
            </thead>
            <tbody>
              {(salaries ?? []).map((salary) => {
                const salaryPaid = paidBySalary.get(salary.id) ?? 0;
                const due = Math.max(0, Number(salary.amount_lyd) - salaryPaid);
                return (
                  <tr key={salary.id}>
                    <td>
                      <p className="font-semibold">{salary.description}</p>
                      <p className="text-xs text-muted">{salary.category}</p>
                    </td>
                    <td className="whitespace-nowrap">{formatDate(salary.incurred_on)}</td>
                    <td className="num font-semibold">{formatPrice(Number(salary.amount_lyd))}</td>
                    <td className="num">{formatPrice(salaryPaid)}</td>
                    <td className="min-w-56">
                      {due > 0 ? (
                        <div className="flex flex-col gap-2">
                          <p className="num font-semibold text-warning">{formatPrice(due)}</p>
                          <AccountingPaymentForm
                            action={recordAccountingExpensePayment}
                            idName="expenseId"
                            recordId={salary.id}
                            defaultDate={today}
                            remaining={due}
                          />
                        </div>
                      ) : <span className="text-xs text-success">مدفوع بالكامل</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <p className="p-4 text-sm text-muted">لا توجد رواتب مسجلة بعد.</p>
        )}
        <p className="border-t border-border px-4 py-3 text-xs text-muted">
          تُعرض أحدث 60 حركة. تُسجل الاستحقاقات تلقائياً من الجداول الفعالة، بينما يبقى تسجيل الدفع خطوة مستقلة.
        </p>
      </Panel>
    </div>
  );
}
