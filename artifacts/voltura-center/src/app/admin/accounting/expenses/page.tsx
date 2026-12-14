import {
  generateAccountingExpenses,
  recordAccountingExpensePayment,
  saveAccountingExpense,
  saveAccountingExpenseTemplate,
} from "@/app/actions/admin";
import { AccountingPaymentForm } from "@/components/admin/accounting/accounting-payment-form";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { EntityForm } from "@/components/admin/entity-form";
import { SelectField, TextField } from "@/components/admin/fields";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "المصاريف والرواتب" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());

export default async function ExpensesPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [{ data: expenses, error: expenseError }, { data: templates, error: templateError }] = await Promise.all([
    supabase.from("accounting_expenses").select("*").order("incurred_on", { ascending: false }).limit(60),
    supabase.from("accounting_expense_templates").select("*").order("is_active", { ascending: false }).order("title"),
  ]);
  const expenseIds = (expenses ?? []).map((expense) => expense.id);
  const paymentsResponse = expenseIds.length
    ? await supabase.from("accounting_expense_payments").select("expense_id,amount_lyd").in("expense_id", expenseIds)
    : null;
  const payments = paymentsResponse?.data ?? [];
  const paymentError = paymentsResponse?.error;
  const loadError = expenseError ?? templateError ?? paymentError;
  const paidByExpense = new Map<number, number>();
  for (const payment of payments) {
    paidByExpense.set(payment.expense_id, (paidByExpense.get(payment.expense_id) ?? 0) + Number(payment.amount_lyd));
  }
  const outstanding = (expenses ?? []).reduce((sum, expense) => sum + Math.max(0, Number(expense.amount_lyd) - (paidByExpense.get(expense.id) ?? 0)), 0);
  const salaries = (expenses ?? []).filter((expense) => expense.expense_type === "salary").reduce((sum, expense) => sum + Number(expense.amount_lyd), 0);
  const operating = (expenses ?? []).filter((expense) => expense.expense_type === "operating").reduce((sum, expense) => sum + Number(expense.amount_lyd), 0);

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="المصاريف والرواتب"
        description="سجّل الرواتب ومصاريف التشغيل، ووزّع الدفعات أو أنشئ مصروفات شهرية متكررة."
      />

      {loadError && (
        <Panel title="تعذر تحميل المصروفات">
          <p className="p-4 text-sm text-danger" role="alert">{loadError.message}</p>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="المصاريف المسجلة" value={formatPrice(salaries + operating)} />
        <StatCard label="الرواتب المسجلة" value={formatPrice(salaries)} />
        <StatCard label="المتبقي غير المدفوع" value={formatPrice(outstanding)} tone={outstanding > 0 ? "warning" : "success"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="تسجيل مصروف أو راتب">
          <div className="p-4">
            <EntityForm action={saveAccountingExpense} submitLabel="حفظ المصروف" resetOnSuccess>
              <SelectField prefix="accounting-expense" name="expenseType" label="نوع المصروف" defaultValue="operating">
                <option value="operating">مصروف تشغيلي</option>
                <option value="salary">راتب</option>
              </SelectField>
              <TextField prefix="accounting-expense" name="category" label="التصنيف" hint="مثال: إنترنت، إيجار، راتب المدير" />
              <TextField prefix="accounting-expense" name="description" label="البيان" />
              <TextField prefix="accounting-expense" name="amountLyd" label="المبلغ · د.ل" type="number" step="1" ltr />
              <TextField prefix="accounting-expense" name="incurredOn" label="تاريخ الاستحقاق" type="date" defaultValue={today} />
            </EntityForm>
          </div>
        </Panel>

        <Panel title="جدولة راتب أو مصروف شهري">
          <div className="flex flex-col gap-5 p-4">
            <div>
              <h3 className="mb-3 text-sm font-semibold">قالب شهري متكرر</h3>
              <EntityForm action={saveAccountingExpenseTemplate} submitLabel="حفظ القالب" resetOnSuccess>
                <TextField prefix="accounting-template" name="title" label="اسم القالب" hint="مثال: راتب المدير" />
                <SelectField prefix="accounting-template" name="expenseType" label="نوع المصروف" defaultValue="salary">
                  <option value="salary">راتب</option>
                  <option value="operating">تشغيلي</option>
                </SelectField>
                <TextField prefix="accounting-template" name="category" label="التصنيف" />
                <TextField prefix="accounting-template" name="amountLyd" label="المبلغ الشهري · د.ل" type="number" step="1" ltr />
                <TextField prefix="accounting-template" name="dayOfMonth" label="يوم الاستحقاق من الشهر" type="number" step="1" defaultValue={1} />
                <TextField prefix="accounting-template" name="startsOn" label="يبدأ من" type="date" defaultValue={today} />
                <TextField prefix="accounting-template" name="endsOn" label="ينتهي في (اختياري)" type="date" />
              </EntityForm>
            </div>
            <div className="border-t border-border pt-4">
              <h3 className="mb-3 text-sm font-semibold">إنشاء مصروفات الشهر</h3>
              <EntityForm action={generateAccountingExpenses} submitLabel="إنشاء هذا الشهر">
                <TextField
                  prefix="accounting-generate"
                  name="month"
                  label="اختر أول يوم من الشهر"
                  type="date"
                  defaultValue={monthStart}
                  className="sm:col-span-2"
                />
              </EntityForm>
              <p className="mt-3 text-xs leading-5 text-muted">لن تتكرر المصروفات إذا ضغطت الزر أكثر من مرة للشهر نفسه.</p>
            </div>
          </div>
          {templates?.length ? (
            <div className="border-t border-border px-4 py-3">
              <h3 className="mb-2 text-sm font-semibold">القوالب المحفوظة</h3>
              <ul className="divide-y divide-border text-sm">
                {templates.map((template) => (
                  <li key={template.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{template.title} · {template.expense_type === "salary" ? "راتب" : "تشغيلي"}</span>
                    <span className="num text-muted">{formatPrice(Number(template.amount_lyd))} / شهر · يوم {template.day_of_month}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel title="المصروفات المسجلة والدفعات">
        {(expenses ?? []).length ? (
          <Table>
            <thead>
              <tr>
                <th>البيان / التصنيف</th>
                <th>النوع</th>
                <th>التاريخ</th>
                <th>المبلغ</th>
                <th>المدفوع</th>
                <th>المتبقي / تسجيل دفعة</th>
              </tr>
            </thead>
            <tbody>
              {(expenses ?? []).map((expense) => {
                const paid = paidByExpense.get(expense.id) ?? 0;
                const due = Math.max(0, Number(expense.amount_lyd) - paid);
                return (
                  <tr key={expense.id}>
                    <td>
                      <p className="font-semibold">{expense.description}</p>
                      <p className="text-xs text-muted">{expense.category}</p>
                    </td>
                    <td>{expense.expense_type === "salary" ? "راتب" : "تشغيلي"}</td>
                    <td className="whitespace-nowrap">{formatDate(expense.incurred_on)}</td>
                    <td className="num font-semibold">{formatPrice(Number(expense.amount_lyd))}</td>
                    <td className="num">{formatPrice(paid)}</td>
                    <td className="min-w-56">
                      {due > 0 ? (
                        <div className="flex flex-col gap-2">
                          <p className="num font-semibold text-warning">{formatPrice(due)}</p>
                          <AccountingPaymentForm
                            action={recordAccountingExpensePayment}
                            idName="expenseId"
                            recordId={expense.id}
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
          <p className="p-4 text-sm text-muted">لا توجد مصروفات مسجلة بعد.</p>
        )}
        <p className="border-t border-border px-4 py-3 text-xs text-muted">تُعرض أحدث 60 مصروفاً. سجّل دفعات المصروف لتحديث الرصيد المستحق.</p>
      </Panel>
    </div>
  );
}
