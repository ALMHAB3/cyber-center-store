import Link from "next/link";
import { FileSearch, Search } from "lucide-react";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";

export const metadata = { title: "فواتير الضمان" };

function pattern(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

export default async function WarrantyInvoicesPage({ searchParams }: PageProps<"/admin/warranties">) {
  await requireAdminPermission("warranties", "view");
  const { q: rawQuery } = await searchParams;
  const queryValue = Array.isArray(rawQuery) ? rawQuery[0] ?? "" : rawQuery ?? "";
  const query = queryValue.trim().slice(0, 120);
  const supabase = await getAdminDataClient("warranties");

  let invoiceIds: string[] | null = null;
  let searchError: string | null = null;
  if (query) {
    const like = pattern(query);
    const [byNumber, byName, byPhone, bySerial] = await Promise.all([
      supabase.from("warranty_invoices").select("id").ilike("invoice_number", like).limit(100),
      supabase.from("warranty_invoices").select("id").ilike("customer_name", like).limit(100),
      supabase.from("warranty_invoices").select("id").ilike("customer_phone", like).limit(100),
      supabase.from("warranty_invoice_items").select("invoice_id").ilike("serial_number", like).limit(100),
    ]);
    const failed = [byNumber.error, byName.error, byPhone.error, bySerial.error].find(Boolean);
    if (failed) {
      searchError = "تعذر البحث في فواتير الضمان الآن.";
      invoiceIds = [];
    } else {
      invoiceIds = [...new Set([
        ...(byNumber.data ?? []).map((invoice) => invoice.id),
        ...(byName.data ?? []).map((invoice) => invoice.id),
        ...(byPhone.data ?? []).map((invoice) => invoice.id),
        ...(bySerial.data ?? []).map((item) => item.invoice_id),
      ])];
    }
  }

  const invoiceQuery = supabase
    .from("warranty_invoices")
    .select("id,invoice_number,customer_name,customer_phone,customer_city,sale_date")
    .order("sale_date", { ascending: false })
    .limit(100);
  const { data: invoices, error } = invoiceIds === null
    ? await invoiceQuery
    : invoiceIds.length
      ? await invoiceQuery.in("id", invoiceIds)
      : { data: [], error: null };
  if (error) searchError = "تعذر تحميل فواتير الضمان الآن.";

  const ids = (invoices ?? []).map((invoice) => invoice.id);
  const { data: invoiceItems, error: invoiceItemsError } = ids.length
    ? await supabase.from("warranty_invoice_items").select("invoice_id,product_name,serial_number").in("invoice_id", ids)
    : { data: [], error: null };
  if (invoiceItemsError) searchError = "تعذر تحميل تفاصيل قطع فواتير الضمان الآن.";
  const itemCounts = new Map<string, number>();
  for (const item of invoiceItems ?? []) {
    itemCounts.set(item.invoice_id, (itemCounts.get(item.invoice_id) ?? 0) + 1);
  }

  return (
    <div>
      <AdminPageHeader title="فواتير الضمان" description="ابحث برقم الفاتورة أو اسم العميل أو هاتفه أو الرقم التسلسلي." />
      <Panel>
        <form action="/admin/warranties" method="get" className="flex flex-col gap-3 p-4 sm:flex-row">
          <label htmlFor="warranty-search" className="sr-only">البحث في فواتير الضمان</label>
          <input
            id="warranty-search"
            name="q"
            defaultValue={query}
            maxLength={120}
            placeholder="رقم الفاتورة أو العميل أو الرقم التسلسلي"
            className="min-h-11 flex-1 rounded-xl border border-border bg-background px-3 text-sm focus:border-primary-strong focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">
            <Search size={16} aria-hidden /> بحث
          </button>
        </form>
      </Panel>

      {searchError ? (
        <p className="mt-4 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">{searchError}</p>
      ) : (
        <div className="mt-5">
          {invoices?.length ? (
            <Panel>
              <Table>
                <thead>
                  <tr>
                    <th>رقم الفاتورة</th>
                    <th>العميل</th>
                    <th>الهاتف</th>
                    <th>تاريخ البيع</th>
                    <th>القطع</th>
                    <th>الفاتورة</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td className="font-semibold num" dir="ltr">{invoice.invoice_number}</td>
                      <td>
                        <span className="font-semibold">{invoice.customer_name}</span>
                        <span className="block text-xs text-muted">{invoice.customer_city}</span>
                      </td>
                      <td className="num" dir="ltr">{invoice.customer_phone}</td>
                      <td>{formatDate(invoice.sale_date)}</td>
                      <td className="num">{itemCounts.get(invoice.id) ?? 0}</td>
                      <td>
                        <Link href={`/admin/warranties/${invoice.id}`} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold text-primary-strong hover:bg-surface-2">
                          <FileSearch size={15} aria-hidden /> عرض
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Panel>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted">
              {query ? "لم نعثر على فاتورة تطابق البحث." : "لا توجد فواتير ضمان مسجلة بعد."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
