import { notFound } from "next/navigation";
import { EditPurchaseReceiptForm } from "@/components/admin/accounting/edit-purchase-receipt-form";
import { AdminPageHeader, Panel } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { getUsdRate } from "@/lib/currency-server";
import { receiptEditLockMessage, receiptEditLockReason } from "@/lib/inventory-receipt-edit-policy";

export const metadata = { title: "تعديل فاتورة الشحن" };

export default async function EditPurchaseReceiptPage({ params }: PageProps<"/admin/accounting/purchases/[id]/edit">) {
  const current = await requireAdminPermission("shipments", "edit");
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();

  const supabase = await getAdminDataClient("shipments", "edit");
  const [{ data: receipt }, rate] = await Promise.all([
    supabase.from("inventory_receipts").select("*").eq("id", id).maybeSingle(),
    getUsdRate(),
  ]);
  if (!receipt) notFound();
  const { data: paymentRows, error: paymentError } = await supabase
    .from("supplier_payments")
    .select("amount_lyd")
    .eq("receipt_id", id);
  const paidBefore = Number(receipt.paid_before_system_lyd ?? 0);
  const paidTotalLyd = paidBefore + (paymentRows ?? []).reduce((sum, payment) => sum + Number(payment.amount_lyd), 0);
  const editLockReason = paymentError
    ? null
    : receiptEditLockReason(receipt.created_at, paidBefore > 0 || (paymentRows?.length ?? 0) > 0);

  if (editLockReason && !current.isOwner) notFound();

  if (paymentError || receipt.one_time_inventory_edit_used_at || receipt.status !== "received") {
    const message = paymentError
      ? "تعذر التحقق من سجل الدفعات؛ أوقفنا التعديل احتياطياً."
      : receipt.one_time_inventory_edit_used_at
        ? "تم استخدام التعديل المالي الوحيد لهذه الشحنة؛ لا يمكن تعديل تكلفتها مرة أخرى."
        : "لا يمكن تعديل فاتورة شحنة لم يتم تأكيد وصولها.";
    return (
      <div className="flex flex-col gap-5">
        <AdminPageHeader
          title="تعديل فاتورة الشحن"
          description={`${receipt.invoice_ref || id.slice(0, 8)}`}
        />
        <Panel title="لا يمكن تعديل هذه الفاتورة">
          <div className="flex flex-col items-start gap-4 p-4">
            <p className="text-sm leading-6 text-muted" role={paymentError ? "alert" : "status"}>{message}</p>
            <LinkButton href="/admin/accounting/purchases" variant="outline">العودة إلى الفواتير</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  const [
    { data: items, error: itemsError },
    { data: suppliers },
    { data: activeProducts },
    { data: attachments },
  ] = await Promise.all([
    supabase.from("inventory_receipt_items").select("*").eq("receipt_id", id).order("id"),
    supabase.from("accounting_suppliers").select("id,name,phone,is_active").order("name"),
    supabase.from("products").select("id,name,sku,stock,is_active").eq("is_active", true).order("name").limit(2000),
    supabase.from("inventory_receipt_attachments").select("object_path,file_name").eq("receipt_id", id).order("created_at"),
  ]);
  if (itemsError || !items?.length) notFound();

  const existingProductIds = [...new Set(items.map((item) => item.product_id))];
  const existingVariantIds = [...new Set(items.flatMap((item) => item.variant_id === null ? [] : [item.variant_id]))];
  const [
    { data: existingProducts },
    { data: variants },
    { data: movements, error: movementError },
  ] = await Promise.all([
    supabase.from("products").select("id,name,sku,stock,is_active").in("id", existingProductIds),
    existingVariantIds.length
      ? supabase.from("product_variants").select("id,color_name,product_id").in("id", existingVariantIds)
      : Promise.resolve({ data: [] }),
    supabase.from("inventory_movements")
      .select("id")
      .in("product_id", existingProductIds)
      .lt("quantity_delta", 0)
      .gte("effective_on", receipt.received_on)
      .limit(1),
  ]);

  const correctionMode = Boolean(editLockReason);
  const correctionBlockMessage = !correctionMode
    ? null
    : !receipt.exchange_rate
      ? "لا يمكن تصحيح فاتورة قديمة لا تحتوي على سعر صرف محفوظ."
      : movementError
        ? "تعذر التحقق من حركات المخزون؛ أوقفنا التصحيح المالي احتياطياً."
        : movements?.length
          ? "لا يمكن تعديل تكلفة الشحنة بعد خروج قطع منها؛ حتى لا تتغير قيمة المخزون أو أرباح المبيعات السابقة."
          : null;
  if (correctionBlockMessage) {
    return (
      <div className="flex flex-col gap-5">
        <AdminPageHeader
          title="تصحيح مالي للشحنة"
          description={`${receipt.invoice_ref || id.slice(0, 8)}`}
        />
        <Panel title="التصحيح المالي غير متاح">
          <div className="flex flex-col items-start gap-4 p-4">
            <p className="text-sm leading-6 text-muted" role="status">{correctionBlockMessage}</p>
            <LinkButton href="/admin/accounting/purchases" variant="outline">العودة إلى الشحنات</LinkButton>
          </div>
        </Panel>
      </div>
    );
  }

  const productsById = new Map<number, NonNullable<typeof activeProducts>[number]>();
  for (const product of [...(activeProducts ?? []), ...(existingProducts ?? [])]) productsById.set(product.id, product);
  for (const item of items) {
    if (!productsById.has(item.product_id)) {
      productsById.set(item.product_id, {
        id: item.product_id,
        name: item.product_name,
        sku: null,
        stock: 0,
        is_active: false,
      });
    }
  }
  const currentRate = Number(receipt.exchange_rate ?? rate);
  const variantNames = new Map((variants ?? []).map((variant) => [variant.id, variant.color_name]));
  const supplierName = suppliers?.find((supplier) => supplier.id === receipt.supplier_id)?.name ?? "المورد";
  const suppliersOptions = (suppliers ?? [])
    .filter((supplier) => supplier.is_active || supplier.id === receipt.supplier_id)
    .map((supplier) => ({ id: supplier.id, label: `${supplier.name} · ${supplier.phone || `#${supplier.id}`}` }));
  if (!suppliersOptions.some((supplier) => supplier.id === receipt.supplier_id)) {
    suppliersOptions.push({ id: receipt.supplier_id, label: `${supplierName} · #${receipt.supplier_id}` });
  }
  const productOptions = [...productsById.values()].map((product) => ({
    id: product.id,
    label: product.sku ? `${product.name} · ${product.sku}` : `${product.name} · #${product.id}`,
    detail: `${product.is_active ? "متاح" : "غير نشط"} · ${product.stock} قطعة`,
  }));
  const signedAttachments = await Promise.all((attachments ?? []).map(async (attachment) => {
    const { data, error } = await supabase.storage.from("supplier-invoices").createSignedUrl(attachment.object_path, 300);
    return { fileName: attachment.file_name, signedUrl: error ? null : data.signedUrl };
  }));
  const lockNotice = correctionMode
    ? `تجاوزت الفاتورة مهلة التعديل أو سُجلت لها دفعة. ${receiptEditLockMessage(editLockReason!)}`
    : !receipt.exchange_rate
      ? "هذه فاتورة قديمة بلا سعر صرف محفوظ؛ يمكنك تعديل رقمها وملاحظاتها فقط."
      : movementError
        ? "تعذر التحقق من حركات المخزون؛ أوقفنا تعديل الأصناف والتكاليف احتياطياً."
        : movements?.length
          ? "توجد حركة مخزون سالبة بعد تسجيل الفاتورة؛ لذلك تبقى الأصناف والكميات والتكاليف والتاريخ ثابتة. يمكنك تعديل رقم الفاتورة والملاحظات فقط."
          : null;

  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeader
        title={correctionMode ? "تصحيح القيمة المالية للشحنة" : "تعديل فاتورة الشحن"}
        description={`${receipt.invoice_ref || id.slice(0, 8)} · ${supplierName}`}
      />
      <EditPurchaseReceiptForm
        receiptId={receipt.id}
        supplierId={receipt.supplier_id}
        suppliers={suppliersOptions}
        products={productOptions}
        invoiceRef={receipt.invoice_ref ?? ""}
        receivedOn={receipt.received_on}
        shippingCostUsd={Number(receipt.shipping_cost_usd ?? 0)}
        customsCostUsd={Number(receipt.customs_cost_usd ?? 0)}
        invoiceCurrency={receipt.supplier_invoice_currency === "CNY" ? "CNY" : "USD"}
        invoiceExchangeRate={Number(receipt.supplier_invoice_fx_rate_cny_per_usd ?? 1)}
        notes={receipt.notes ?? ""}
        items={items.map((item) => {
          const product = productsById.get(item.product_id);
          return {
            productId: String(item.product_id),
            productName: product?.name ?? item.product_name,
            variantId: item.variant_id === null ? "" : String(item.variant_id),
            variantLabel: item.variant_id === null ? "" : variantNames.get(item.variant_id) ?? "لون محفوظ",
            quantity: String(item.quantity),
            unitCostInvoice: String(Number(
              item.supplier_unit_cost_original ?? item.unit_cost_usd ?? 0,
            ).toFixed(2)),
          };
        })}
        attachments={signedAttachments}
        exchangeRate={currentRate}
        paidTotalLyd={paidTotalLyd}
        lockNotice={lockNotice}
        correctionMode={correctionMode}
        legacyCurrency={!receipt.exchange_rate}
      />
    </div>
  );
}
