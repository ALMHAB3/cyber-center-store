import { saveAccountingSupplier, recordSupplierPayment } from "@/app/actions/admin";
import { AccountingPaymentForm } from "@/components/admin/accounting/accounting-payment-form";
import { PurchaseReceiptForm } from "@/components/admin/accounting/purchase-receipt-form";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "الموردون والشحنات" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());

export default async function PurchasesPage() {
  const supabase = await createClient();
  const [{ data: suppliers, error: supplierError }, { data: products, error: productError }, { data: receipts, error: receiptError }] = await Promise.all([
    supabase.from("accounting_suppliers").select("id,name,phone,email,is_active").order("name"),
    supabase.from("products").select("id,name,sku,stock").eq("is_active", true).order("name").limit(2000),
    supabase.from("inventory_receipts").select("*").order("received_on", { ascending: false }).limit(30),
  ]);
  const receiptIds = (receipts ?? []).map((receipt) => receipt.id);
  const [itemsResponse, paymentsResponse] = receiptIds.length
    ? await Promise.all([
      supabase.from("inventory_receipt_items").select("*").in("receipt_id", receiptIds),
      supabase.from("supplier_payments").select("receipt_id,amount_lyd").in("receipt_id", receiptIds),
    ])
    : [null, null];
  const items = itemsResponse?.data ?? [];
  const payments = paymentsResponse?.data ?? [];
  const loadError = supplierError ?? productError ?? receiptError ?? itemsResponse?.error ?? paymentsResponse?.error;
  const supplierNames = new Map((suppliers ?? []).map((supplier) => [supplier.id, supplier.name]));
  const itemsByReceipt = new Map<string, typeof items>();
  for (const item of items) {
    itemsByReceipt.set(item.receipt_id, [...(itemsByReceipt.get(item.receipt_id) ?? []), item]);
  }
  const paidByReceipt = new Map<string, number>();
  for (const payment of payments) {
    paidByReceipt.set(payment.receipt_id, (paidByReceipt.get(payment.receipt_id) ?? 0) + Number(payment.amount_lyd));
  }
  const totalDue = (receipts ?? []).reduce((sum, receipt) => sum + Math.max(0, Number(receipt.total_cost_lyd) - (paidByReceipt.get(receipt.id) ?? 0)), 0);

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="الموردون والشحنات"
        description="سجّل فواتير البضاعة وتكاليف الشحن والجمارك. تُضاف الكميات للمخزون ويُحدّث متوسط تكلفة المنتج."
      />

      {loadError && (
        <Panel title="تعذر تحميل بيانات المشتريات">
          <p className="p-4 text-sm text-danger" role="alert">{loadError.message}</p>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="الموردون" value={suppliers?.length ?? 0} />
        <StatCard label="الشحنات المسجلة" value={receipts?.length ?? 0} />
        <StatCard label="المتبقي للموردين" value={formatPrice(totalDue)} tone={totalDue > 0 ? "warning" : "success"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <Panel title="تسجيل شحنة / فاتورة شراء">
          <PurchaseReceiptForm
            suppliers={(suppliers ?? []).filter((supplier) => supplier.is_active).map(({ id, name }) => ({ id, name }))}
            products={(products ?? []).map(({ id, name, sku, stock }) => ({ id, name, sku, stock }))}
            today={todayInTripoli()}
          />
        </Panel>

        <Panel title="إضافة مورد">
          <div className="p-4">
            <EntityForm action={saveAccountingSupplier} submitLabel="حفظ المورد" resetOnSuccess>
              <TextField prefix="accounting-supplier" name="name" label="اسم المورد" />
              <TextField prefix="accounting-supplier" name="phone" label="الهاتف" />
              <TextField prefix="accounting-supplier" name="email" label="البريد الإلكتروني" type="email" />
              <TextField prefix="accounting-supplier" name="notes" label="ملاحظات" />
            </EntityForm>
          </div>
          <div className="border-t border-border p-4">
            <h3 className="mb-3 text-sm font-semibold">قائمة الموردين</h3>
            {suppliers?.length ? (
              <ul className="divide-y divide-border text-sm">
                {suppliers.map((supplier) => (
                  <li key={supplier.id} className="flex items-center justify-between gap-3 py-2">
                    <span>{supplier.name}{!supplier.is_active && <span className="ms-2 text-xs text-muted">غير نشط</span>}</span>
                    <span className="text-xs text-muted">{supplier.phone || supplier.email || "—"}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">لا يوجد موردون مسجلون بعد.</p>}
          </div>
        </Panel>
      </div>

      <Panel title="آخر الشحنات وأرصدة الموردين">
        {(receipts ?? []).length ? (
          <Table>
            <thead>
              <tr>
                <th>الفاتورة / المورد</th>
                <th>تاريخ الاستلام</th>
                <th>المنتجات</th>
                <th>إجمالي التكلفة</th>
                <th>المدفوع</th>
                <th>المتبقي / تسجيل دفعة</th>
              </tr>
            </thead>
            <tbody>
              {(receipts ?? []).map((receipt) => {
                const paid = paidByReceipt.get(receipt.id) ?? 0;
                const due = Math.max(0, Number(receipt.total_cost_lyd) - paid);
                const receiptItems = itemsByReceipt.get(receipt.id) ?? [];
                return (
                  <tr key={receipt.id}>
                    <td>
                      <p className="font-semibold">{receipt.invoice_ref || receipt.id.slice(0, 8)}</p>
                      <p className="text-xs text-muted">{supplierNames.get(receipt.supplier_id) ?? "مورد غير معروف"}</p>
                    </td>
                    <td className="whitespace-nowrap">{formatDate(receipt.received_on)}</td>
                    <td className="min-w-48">
                      {receiptItems.map((item) => (
                        <p key={item.id} className="text-xs leading-5">
                          {item.product_name} × {item.quantity} <span className="text-muted">({formatPrice(Number(item.landed_cost_lyd))})</span>
                        </p>
                      ))}
                    </td>
                    <td className="num font-semibold">{formatPrice(Number(receipt.total_cost_lyd))}</td>
                    <td className="num">{formatPrice(paid)}</td>
                    <td className="min-w-56">
                      {due > 0 ? (
                        <div className="flex flex-col gap-2">
                          <p className="num font-semibold text-warning">{formatPrice(due)}</p>
                          <AccountingPaymentForm
                            action={recordSupplierPayment}
                            idName="receiptId"
                            recordId={receipt.id}
                            defaultDate={todayInTripoli()}
                            remaining={due}
                          />
                        </div>
                      ) : <span className="text-xs text-success">مسددة بالكامل</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <p className="p-4 text-sm text-muted">لا توجد شحنات مسجلة. سجّل أول فاتورة لبدء تتبع المخزون والتكلفة.</p>
        )}
      </Panel>
    </div>
  );
}
