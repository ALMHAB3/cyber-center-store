import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import WarrantyInvoiceDocument from "@/components/admin/warranty-invoice-document";
import { buttonClass } from "@/components/ui/button";
import type { WarrantyInvoiceItem } from "@/components/admin/warranty-invoice-document";

export const metadata = { title: "فاتورة الضمان" };

type InvoiceCurrency = "LYD" | "USD";

function asCurrency(value: string): InvoiceCurrency {
  return value === "USD" ? "USD" : "LYD";
}

function roundUsd(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export default async function WarrantyInvoicePage({ params }: PageProps<"/admin/warranties/[id]">) {
  await requireAdminPermission("warranties", "view");
  const { id } = await params;
  const supabase = await getAdminDataClient("warranties");
  const [{ data: invoice, error: invoiceError }, { data: items, error: itemsError }] = await Promise.all([
    supabase
      .from("warranty_invoices")
      .select("id,invoice_number,customer_name,customer_phone,customer_city,sale_date,currency,order_id,manual_sale_id")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("warranty_invoice_items")
      .select("serial_id,product_name,variant_name,sku,serial_number,warranty_months,warranty_expires_on")
      .eq("invoice_id", id)
      .order("id", { ascending: true }),
  ]);
  if (invoiceError || itemsError) {
    return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل فاتورة الضمان الآن.</p>;
  }
  if (!invoice) notFound();

  const invoiceRows = items ?? [];
  const serialIds = invoiceRows.map((item) => item.serial_id);
  const { data: serials, error: serialsError } = serialIds.length
    ? await supabase
      .from("warranty_serials")
      .select("id,order_item_id,manual_sale_item_id")
      .in("id", serialIds)
    : { data: [], error: null };
  if (serialsError) {
    return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل بيانات أسعار فاتورة الضمان الآن.</p>;
  }

  const serialById = new Map((serials ?? []).map((serial) => [serial.id, serial]));
  let totalLyd: number | null = null;
  let totalUsd: number | null = null;
  let exchangeRateLyd: number | null = null;
  const pricesByOrderItem = new Map<number, { unitPriceLyd: number | null; unitPriceUsd: number | null }>();
  const pricesByManualItem = new Map<number, { unitPriceLyd: number | null; unitPriceUsd: number | null }>();

  if (invoice.order_id) {
    const [{ data: order, error: orderError }, { data: orderItems, error: orderItemsError }] = await Promise.all([
      supabase
        .from("orders")
        .select("payment_currency,payment_total,payment_exchange_rate_lyd")
        .eq("id", invoice.order_id)
        .maybeSingle(),
      supabase
        .from("order_items")
        .select("id,unit_sale_price,unit_sale_price_usd")
        .eq("order_id", invoice.order_id),
    ]);
    if (orderError || orderItemsError) {
      return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل أسعار الطلب وقت الشراء.</p>;
    }
    for (const item of orderItems ?? []) {
      pricesByOrderItem.set(item.id, {
        unitPriceLyd: item.unit_sale_price,
        unitPriceUsd: item.unit_sale_price_usd,
      });
    }
    if (order) {
      const currency = asCurrency(order.payment_currency);
      exchangeRateLyd = order.payment_exchange_rate_lyd;
      if (currency === "USD") {
        totalUsd = order.payment_total;
        totalLyd = exchangeRateLyd && exchangeRateLyd > 0
          ? Math.round(order.payment_total * exchangeRateLyd)
          : null;
      } else {
        totalLyd = order.payment_total;
        totalUsd = exchangeRateLyd && exchangeRateLyd > 0
          ? roundUsd(order.payment_total / exchangeRateLyd)
          : null;
      }
    }
  } else if (invoice.manual_sale_id) {
    const { data: sale, error: saleError } = await supabase
      .from("manual_sales")
      .select("currency,total_original,total_lyd,exchange_rate_lyd")
      .eq("id", invoice.manual_sale_id)
      .maybeSingle();
    if (saleError) {
      return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل أسعار البيع وقت الشراء.</p>;
    }
    const manualItemIds = [...new Set(
      (serials ?? []).flatMap((serial) => serial.manual_sale_item_id === null ? [] : [serial.manual_sale_item_id]),
    )];
    const { data: manualItems, error: manualItemsError } = manualItemIds.length
      ? await supabase
        .from("manual_sale_items")
        .select("id,unit_price")
        .in("id", manualItemIds)
      : { data: [], error: null };
    if (manualItemsError) {
      return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل أسعار المنتجات في فاتورة الضمان.</p>;
    }
    if (sale) {
      const currency = asCurrency(sale.currency);
      exchangeRateLyd = sale.exchange_rate_lyd;
      if (currency === "USD") {
        totalUsd = sale.total_original;
        totalLyd = sale.total_lyd;
      } else {
        totalLyd = sale.total_original;
        totalUsd = exchangeRateLyd > 0 ? roundUsd(sale.total_original / exchangeRateLyd) : null;
      }
      for (const item of manualItems ?? []) {
        const unitPrice = item.unit_price;
        pricesByManualItem.set(item.id, currency === "USD"
          ? { unitPriceLyd: Math.round(unitPrice * exchangeRateLyd), unitPriceUsd: unitPrice }
          : { unitPriceLyd: unitPrice, unitPriceUsd: roundUsd(unitPrice / exchangeRateLyd) });
      }
    }
  }

  const invoiceItems: WarrantyInvoiceItem[] = invoiceRows.map((item) => {
    const serial = serialById.get(item.serial_id);
    const sourcePrice = serial?.order_item_id !== null && serial?.order_item_id !== undefined
      ? pricesByOrderItem.get(serial.order_item_id)
      : serial?.manual_sale_item_id !== null && serial?.manual_sale_item_id !== undefined
        ? pricesByManualItem.get(serial.manual_sale_item_id)
        : undefined;
    return {
      productName: item.product_name,
      variantName: item.variant_name,
      sku: item.sku,
      serialNumber: item.serial_number,
      warrantyMonths: item.warranty_months,
      warrantyExpiresOn: item.warranty_expires_on,
      unitPriceLyd: sourcePrice?.unitPriceLyd ?? null,
      unitPriceUsd: sourcePrice?.unitPriceUsd ?? null,
    };
  });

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
        currency={asCurrency(invoice.currency)}
        totalLyd={totalLyd}
        totalUsd={totalUsd}
        exchangeRateLyd={exchangeRateLyd}
      />
    </div>
  );
}
