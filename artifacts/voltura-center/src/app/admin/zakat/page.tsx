import { saveZakatAssessment } from "@/app/actions/admin";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { ZakatDateFields } from "@/components/admin/zakat-date-fields";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { formatHijriDate, ZAKAT_HIJRI_CALENDAR_LABEL } from "@/lib/hijri-calendar";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "تقدير زكاة المال" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());

export default async function ZakatPage() {
  const supabase = await createClient();
  const today = todayInTripoli();
  const [{ data: assessments, error: assessmentError }, { data: opening, error: openingError }] = await Promise.all([
    supabase.from("zakat_assessments").select("*").order("assessment_date", { ascending: false }).order("created_at", { ascending: false }).limit(20),
    supabase.from("accounting_opening_balances").select("*").eq("id", 1).maybeSingle(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="تقدير زكاة المال"
        description="صفحة مستقلة لتقدير الأصول والالتزامات المسجلة، منفصلة عن تقارير المحاسبة."
      />

      <Panel title="تنبيه مهم">
        <div className="space-y-2 p-4 text-sm leading-6 text-muted">
          <p>هذا تقدير حسابي وليس فتوى شرعية أو استشارة محاسبية. طريقة احتساب النصاب والديون والأصول التجارية قد تختلف بحسب الرأي الشرعي وحالة المتجر.</p>
          <p>يعرض النظام التاريخ الهجري وفق تقويم {ZAKAT_HIJRI_CALENDAR_LABEL}، ويحسب اكتمال الحول عند الذكرى الهجرية السنوية. أدخل قيمة النصاب بالدينار وفق المعيار الذي تتبعه؛ وتظهر الزكاة صفراً إذا لم يكتمل الحول أو لم يبلغ صافي المال النصاب.</p>
          <p>قد تختلف الرؤية المحلية بيوم؛ يحتفظ النظام بالتاريخ الميلادي لتراجعه وتعديله وفق المعيار الذي تتبعه.</p>
          <p>قيمة المخزون تعتمد على حركات المخزون المسجلة منذ بدء النظام؛ لا تتوفر بيانات تاريخية موثوقة قبل ذلك التاريخ.</p>
        </div>
      </Panel>

      {assessmentError && (
        <Panel title="تعذر تحميل التقديرات السابقة">
          <p className="p-4 text-sm text-danger" role="alert">{assessmentError.message}</p>
        </Panel>
      )}
      {openingError && (
        <Panel title="تعذر تحميل الأرصدة الافتتاحية">
          <p className="p-4 text-sm text-danger" role="alert">{openingError.message}</p>
        </Panel>
      )}

      <Panel title="إنشاء تقدير جديد">
        <div className="p-4">
          <EntityForm action={saveZakatAssessment} submitLabel="حساب وحفظ التقدير">
            <ZakatDateFields today={today} />
            <TextField prefix="zakat" name="nisabLyd" label="النصاب المعتمد · د.ل" type="number" step="1" ltr hint="أدخل قيمة النصاب بنفسك وفق السعر والمعيار الذي تتبعه." />
            <TextField prefix="zakat" name="cashLyd" label="النقدية بالصندوق · د.ل" type="number" step="1" defaultValue={opening?.cash_lyd ?? 0} ltr />
            <TextField prefix="zakat" name="bankLyd" label="الرصيد المصرفي · د.ل" type="number" step="1" defaultValue={opening?.bank_lyd ?? 0} ltr />
            <TextField prefix="zakat" name="receivablesLyd" label="الذمم المدينة · د.ل" type="number" step="1" defaultValue={opening?.receivables_lyd ?? 0} ltr />
            <TextField prefix="zakat" name="otherLiabilitiesLyd" label="التزامات أخرى · د.ل" type="number" step="1" defaultValue={opening?.other_liabilities_lyd ?? 0} ltr />
          </EntityForm>
          <p className="mt-4 text-xs leading-5 text-muted">
            يضيف النظام قيمة المخزون المسجلة ويخصم مستحقات الموردين والمصروفات غير المدفوعة حتى تاريخ التقييم. لا يشمل ذلك أصولاً أو ديوناً لم تُسجّل في النظام.
          </p>
        </div>
      </Panel>

      <Panel title="سجل التقديرات المحفوظة">
        {(assessments ?? []).length ? (
          <Table>
            <thead>
              <tr>
                <th>تاريخ التقييم (ميلادي / هجري)</th>
                <th>صافي المال الزكوي</th>
                <th>النصاب</th>
                <th>الحول (بداية / نهاية)</th>
                <th>الزكاة التقديرية</th>
                <th>تفاصيل الأصول والالتزامات</th>
              </tr>
            </thead>
            <tbody>
              {(assessments ?? []).map((assessment) => (
                <tr key={assessment.id}>
                  <td className="whitespace-nowrap">
                    <div>{formatDate(assessment.assessment_date)} م</div>
                    <div className="text-xs text-muted">{formatHijriDate(assessment.assessment_date)}</div>
                  </td>
                  <td className="num font-semibold">{formatPrice(Number(assessment.net_zakatable_lyd))}</td>
                  <td className="num">{formatPrice(Number(assessment.nisab_lyd))}</td>
                  <td className="whitespace-nowrap text-xs leading-5">
                    <div>
                      <span className="text-muted">من:</span> {formatDate(assessment.haul_start_date)} م
                    </div>
                    <div className="text-muted">{formatHijriDate(assessment.haul_start_date)}</div>
                    <div className="mt-1">
                      <span className="text-muted">إلى:</span> {formatDate(assessment.haul_end_date)} م
                    </div>
                    <div className="text-muted">{formatHijriDate(assessment.haul_end_date)}</div>
                    <div className={assessment.haul_complete ? "mt-1 text-success" : "mt-1 text-warning"}>
                      {assessment.haul_complete ? "مكتمل" : "غير مكتمل"}
                    </div>
                  </td>
                  <td className="num font-bold">{formatPrice(Number(assessment.zakat_due_lyd))}</td>
                  <td className="min-w-56 text-xs leading-5 text-muted">
                    نقد {formatPrice(Number(assessment.cash_lyd))} · بنك {formatPrice(Number(assessment.bank_lyd))}<br />
                    مخزون {formatPrice(Number(assessment.inventory_value_lyd))} · ذمم {formatPrice(Number(assessment.receivables_lyd))}<br />
                    موردون {formatPrice(Number(assessment.supplier_payables_lyd))} · مصروفات غير مدفوعة {formatPrice(Number(assessment.unpaid_expenses_lyd))}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="p-4 text-sm text-muted">لا توجد تقديرات محفوظة بعد.</p>
        )}
      </Panel>
    </div>
  );
}
