import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import WarrantyInvoiceDocument from "@/components/admin/warranty-invoice-document";
import { buttonClass } from "@/components/ui/button";
import type { WarrantyInvoiceItem } from "@/components/admin/warranty-invoice-document";

export const metadata = { title: "فاتورة الضمان" };

export default async function WarrantyInvoicePage({ params }: PageProps<"/admin/warranties/[id]">) {
  await requireAdminPermission("warranties", "view");
  const { id } = await params;
  const supabase = await getAdminDataClient("warranties");
  const [{ data: invoice, error: invoiceError }, { data: items, error: itemsError }] = await Promise.all([
    supabase
      .from("warranty_invoices")
      .select("id,invoice_number,customer_name,customer_phone,customer_city,sale_date")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("warranty_invoice_items")
      .select("product_name,variant_name,sku,serial_number,warranty_months,warranty_expires_on")
      .eq("invoice_id", id)
      .order("id", { ascending: true }),
  ]);
  if (invoiceError || itemsError) {
    return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل فاتورة الضمان الآن.</p>;
  }
  if (!invoice) notFound();

  const invoiceItems: WarrantyInvoiceItem[] = (items ?? []).map((item) => ({
    productName: item.product_name,
    variantName: item.variant_name,
    sku: item.sku,
    serialNumber: item.serial_number,
    warrantyMonths: item.warranty_months,
    warrantyExpiresOn: item.warranty_expires_on,
  }));

  return (
    <div>
      <div className="mb-4 print:hidden">
        <Link href="/admin/warranties" className={buttonClass("ghost", "sm")}>
          <ChevronRight size={16} aria-hidden /> فواتير الضمان
        </Link>
      </div>
      <WarrantyInvoiceDocument
        invoiceNumber={invoice.invoice_number}
        customerName={invoice.customer_name}
        customerPhone={invoice.customer_phone}
        customerCity={invoice.customer_city}
        saleDate={invoice.sale_date}
        items={invoiceItems}
      />
    </div>
  );
}
