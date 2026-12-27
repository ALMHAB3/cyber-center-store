import { saveAccountingSupplier } from "@/app/actions/admin";
import { randomUUID } from "node:crypto";
import { PurchaseReceiptForm } from "@/components/admin/accounting/purchase-receipt-form";
import { ShipmentArrivalForm } from "@/components/admin/accounting/shipment-arrival-form";
import { AdminPageHeader, Panel, StatCard, Table } from "@/components/admin/ui";
import { Button, LinkButton } from "@/components/ui/button";
import { EntityForm } from "@/components/admin/entity-form";
import { TextField } from "@/components/admin/fields";
import { Field, Input } from "@/components/ui/form";
import { getUsdRate } from "@/lib/currency-server";
import { formatUsd, formatUsdCost } from "@/lib/currency";
import { formatSupplierInvoiceAmount, type SupplierInvoiceCurrency } from "@/lib/supplier-invoice-currency";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { formatDate, formatNumber, formatPrice, normalizeSearch } from "@/lib/format";
import { receiptEditLockReason } from "@/lib/inventory-receipt-edit-policy";
import { Pagination } from "@/components/listing/pagination";
import { summarizeSupplierPayments } from "@/lib/shipment-payment-summary";

export const metadata = { title: "الشحنات" };

const todayInTripoli = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
const RECEIPTS_PAGE_SIZE = 30;

export default async function PurchasesPage({ searchParams }: PageProps<"/admin/accounting/purchases">) {
  const current = await requireAdminPermission("shipments", "view");
  const params = await searchParams;
  const rawQuery = typeof params.q === "string" ? params.q : "";
  const query = normalizeSearch(rawQuery).replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().slice(0, 80);
  const page = Math.max(1, Number(params.page) || 1);
  const supabase = await getAdminDataClient("shipments");
  const today = todayInTripoli();
  const exportFrom = `${today.slice(0, 7)}-01`;
  const [
    { data: suppliers, error: supplierError },
    { data: products, error: productError },
    { data: categories, error: categoryError },
    { data: brands, error: brandError },
    { data: pendingReceipts, count: pendingReceiptCount, error: pendingReceiptError },
    rate,
  ] = await Promise.all([
    supabase.from("accounting_suppliers").select("id,name,phone,email,is_active").order("name"),
    supabase.from("products").select("id,name,sku,stock").eq("is_active", true).order("name").limit(2000),
    supabase.from("categories").select("id,name,parent_id").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("brands").select("id,name").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("inventory_receipts").select("*", { count: "exact" }).eq("status", "in_transit").order("expected_arrival_on").order("created_at", { ascending: false }).limit(100),
    getUsdRate(),
  ]);
  let receiptQuery = supabase.from("inventory_receipts").select("*", { count: "exact" })
    .eq("status", "received")
    .order("received_on", { ascending: false }).order("created_at", { ascending: false });
  if (query) {
    const supplierIds = (suppliers ?? [])
      .filter((supplier) => normalizeSearch(supplier.name).includes(query.toLocaleLowerCase()))
      .map((supplier) => supplier.id);
    const filters = [`invoice_ref.ilike.%${query}%`];
    if (supplierIds.length) filters.push(`supplier_id.in.(${supplierIds.join(",")})`);
    receiptQuery = receiptQuery.or(filters.join(","));
  }
  const { data: receipts, count: receiptCount, error: receiptError } = await receiptQuery
    .range((page - 1) * RECEIPTS_PAGE_SIZE, page * RECEIPTS_PAGE_SIZE - 1);
  const receiptIds = [...new Set([
    ...(receipts ?? []).map((receipt) => receipt.id),
    ...(pendingReceipts ?? []).map((receipt) => receipt.id),
  ])];
  const [itemsResponse, paymentsResponse, attachmentsResponse] = receiptIds.length
    ? await Promise.all([
      supabase.from("inventory_receipt_items").select("*").in("receipt_id", receiptIds),
      supabase.from("supplier_payments")
        .select("id,receipt_id,amount_lyd,amount_usd,exchange_rate,paid_on,payment_method,payment_type,bank_name,notes")
        .in("receipt_id", receiptIds)
        .order("paid_on", { ascending: true })
        .order("id", { ascending: true }),
      supabase.from("inventory_receipt_attachments").select("*").in("receipt_id", receiptIds).order("created_at"),
    ])
    : [null, null, null];
  const items = itemsResponse?.data ?? [];
  const payments = paymentsResponse?.data ?? [];
  const attachments = attachmentsResponse?.data ?? [];
  const signedAttachments = await Promise.all(attachments.map(async (attachment) => {
    const { data, error } = await supabase.storage.from("supplier-invoices").createSignedUrl(attachment.object_path, 300);
    return { ...attachment, signedUrl: error ? null : data.signedUrl };
  }));
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const variantIds = [...new Set(items.map((item) => item.variant_id).filter((id): id is number => id !== null))];
  const [stockResponse, variantsResponse] = await Promise.all([
    productIds.length
      ? supabase.from("products").select("id,stock").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    variantIds.length
      ? supabase.from("product_variants").select("id,color_name,stock").in("id", variantIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const currentStockByProduct = new Map((stockResponse.data ?? []).map((product) => [product.id, Number(product.stock)]));
  const currentVariantById = new Map((variantsResponse.data ?? []).map((variant) => [variant.id, variant]));
  const loadError = supplierError ?? productError ?? categoryError ?? brandError ?? pendingReceiptError ?? receiptError ?? itemsResponse?.error ?? paymentsResponse?.error ?? attachmentsResponse?.error ?? stockResponse.error ?? variantsResponse.error;
  const supplierNames = new Map((suppliers ?? []).map((supplier) => [supplier.id, supplier.name]));
  const itemsByReceipt = new Map<string, typeof items>();
  for (const item of items) {
    itemsByReceipt.set(item.receipt_id, [...(itemsByReceipt.get(item.receipt_id) ?? []), item]);
  }
  const attachmentsByReceipt = new Map<string, typeof signedAttachments>();
  for (const attachment of signedAttachments) {
    attachmentsByReceipt.set(attachment.receipt_id, [...(attachmentsByReceipt.get(attachment.receipt_id) ?? []), attachment]);
  }
  const paidByReceipt = new Map<string, { lyd: number; usd: number; legacyLyd: number }>();
  const paymentsByReceipt = new Map<string, NonNullable<typeof paymentsResponse>["data"]>();
  for (const payment of payments) {
    const summary = paidByReceipt.get(payment.receipt_id) ?? { lyd: 0, usd: 0, legacyLyd: 0 };
    summary.lyd += Number(payment.amount_lyd);
    if (payment.amount_usd === null) summary.legacyLyd += Number(payment.amount_lyd);
    else summary.usd += Number(payment.amount_usd);
    paidByReceipt.set(payment.receipt_id, summary);
    paymentsByReceipt.set(payment.receipt_id, [...(paymentsByReceipt.get(payment.receipt_id) ?? []), payment]);
  }
  const totalDue = [...(receipts ?? []), ...(pendingReceipts ?? [])].reduce(
    (sum, receipt) => sum + summarizeSupplierPayments(receipt, paymentsByReceipt.get(receipt.id) ?? []).totalDue,
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="الشحنات"
        description="تُسجّل فاتورة البضاعة قبل وصولها، وتبقى الكميات خارج المخزون حتى تأكيد الوصول. يمكن تسجيل دفعات المورد قبل الوصول وبعده."
      />

      {loadError && (
        <Panel title="تعذر تحميل بيانات المشتريات">
          <p className="p-4 text-sm text-danger" role="alert">{loadError.message}</p>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="الموردون" value={suppliers?.length ?? 0} />
        <StatCard label="الفواتير الواصلة" value={receiptCount ?? receipts?.length ?? 0} />
        <StatCard
          label="شحنات في الطريق"
          value={pendingReceiptCount ?? pendingReceipts?.length ?? 0}
          hint={(pendingReceiptCount ?? 0) > (pendingReceipts?.length ?? 0) ? `يعرض أول ${pendingReceipts?.length ?? 0} شحنة` : undefined}
          tone={pendingReceiptCount ? "warning" : undefined}
        />
        <StatCard
          label="المتبقي في النتائج المعروضة"
          value={formatPrice(totalDue)}
          hint={`≈ ${formatUsd(rate > 0 ? totalDue / rate : 0)} بسعر الصرف الحالي`}
          tone={totalDue > 0 ? "warning" : "success"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        {hasAdminPermission(current.profile?.admin_permissions, "shipments", "create") && <Panel title="تسجيل شحنة / فاتورة شراء">
          <PurchaseReceiptForm
            suppliers={(suppliers ?? []).filter((supplier) => supplier.is_active).map(({ id, name, phone }) => ({ id, name, phone }))}
            products={(products ?? []).map(({ id, name, sku, stock }) => ({ id, name, sku, stock }))}
            categories={(categories ?? []).map(({ id, name, parent_id }) => ({ id, name, parentId: parent_id }))}
            brands={(brands ?? []).map(({ id, name }) => ({ id, name }))}
            rate={rate}
            initialIdempotencyKey={randomUUID()}
          />
        </Panel>}

        <Panel title="إضافة مورد">
          <div className="p-4">
            {hasAdminPermission(current.profile?.admin_permissions, "shipments", "create") && <EntityForm action={saveAccountingSupplier} submitLabel="حفظ المورد" resetOnSuccess>
              <TextField prefix="accounting-supplier" name="name" label="اسم المورد" />
              <TextField prefix="accounting-supplier" name="phone" label="الهاتف" />
              <TextField prefix="accounting-supplier" name="email" label="البريد الإلكتروني" type="email" />
              <TextField prefix="accounting-supplier" name="notes" label="ملاحظات" />
            </EntityForm>}
            {!hasAdminPermission(current.profile?.admin_permissions, "shipments", "create") && <p className="text-sm text-muted">حسابك يتيح مشاهدة الموردين فقط.</p>}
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

      <Panel
        title="الشحنات في الطريق"
        actions={<span className="text-xs text-muted">{pendingReceipts?.length ?? 0} فاتورة لم تصل بعد</span>}
      >
        {pendingReceipts?.length ? (
          <Table>
            <thead>
              <tr>
                <th>الفاتورة والمورد</th>
                <th>موعد الوصول المتوقع</th>
                <th>الأصناف المسجلة</th>
                <th>قيمة الفاتورة</th>
                <th>المتبقي للمورد</th>
                <th>تأكيد الوصول</th>
              </tr>
            </thead>
            <tbody>
              {pendingReceipts.map((receipt) => {
                const paidSummary = paidByReceipt.get(receipt.id) ?? { lyd: 0, usd: 0, legacyLyd: 0 };
                const paidBefore = Number(receipt.paid_before_system_lyd ?? 0);
                const paid = paidSummary.lyd + paidBefore;
                const paymentSummary = summarizeSupplierPayments(receipt, paymentsByReceipt.get(receipt.id) ?? []);
                const due = paymentSummary.totalDue;
                const pendingLines = Array.isArray(receipt.pending_items)
                  ? receipt.pending_items as Record<string, unknown>[]
                  : [];
                return (
                  <tr key={receipt.id}>
                    <td>
                      <p className="font-semibold">{receipt.invoice_ref || receipt.id.slice(0, 8)}</p>
                      <p className="text-xs text-muted">{supplierNames.get(receipt.supplier_id) ?? "مورد غير معروف"}</p>
                      {attachmentsByReceipt.get(receipt.id)?.map((attachment) => attachment.signedUrl ? (
                        <a key={attachment.id} href={attachment.signedUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block max-w-56 truncate text-xs font-medium text-primary-strong underline">
                          فتح الفاتورة: {attachment.file_name}
                        </a>
                      ) : <span key={attachment.id} className="mt-1 block text-xs text-danger">تعذر فتح مرفق {attachment.file_name}</span>)}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="rounded-full bg-warning/10 px-2 py-1 text-xs font-semibold text-warning">في الطريق</span>
                      <p className="mt-2">{receipt.expected_arrival_on ? formatDate(receipt.expected_arrival_on) : "غير محدد"}</p>
                    </td>
                    <td className="min-w-40">
                      {pendingLines.map((line, index) => {
                        const productId = Number(line.product_id);
                        const newProduct = line.new_product && typeof line.new_product === "object"
                          ? line.new_product as Record<string, unknown>
                          : null;
                        const name = typeof newProduct?.name === "string"
                          ? newProduct.name
                          : (products ?? []).find((product) => product.id === productId)?.name ?? "منتج موجود";
                        const invoiceCurrency: SupplierInvoiceCurrency = receipt.supplier_invoice_currency === "CNY" ? "CNY" : "USD";
                        const unitCostOriginal = Number(line.unit_cost_invoice ?? line.unit_cost_usd ?? 0);
                        return (
                          <p key={`${receipt.id}-pending-${index}`} className="text-xs leading-5">
                            {name} × <bdi dir="ltr" className="num">{formatNumber(Number(line.quantity) || 0)}</bdi> قطعة
                            {" · "}{formatSupplierInvoiceAmount(unitCostOriginal, invoiceCurrency)} للقطعة
                          </p>
                        );
                      })}
                      <p className="mt-1 text-xs text-warning">لا تدخل هذه الكميات في المخزون قبل الوصول.</p>
                    </td>
                    <td className="num font-semibold">
                      <p>فاتورة البضائع: {formatSupplierInvoiceAmount(
                        Number(receipt.supplier_invoice_total_original ?? receipt.goods_cost_usd ?? 0),
                        receipt.supplier_invoice_currency === "CNY" ? "CNY" : "USD",
                      )}</p>
                      <p>{receipt.total_cost_usd !== null ? formatUsd(Number(receipt.total_cost_usd)) : "—"}</p>
                      {receipt.supplier_invoice_currency === "CNY" && (
                        <p className="mt-1 text-xs font-normal text-muted">
                          سعر التحويل: 1 دولار = {Number(receipt.supplier_invoice_fx_rate_cny_per_usd).toLocaleString("ar-LY")} يوان
                        </p>
                      )}
                      <p className="mt-1 text-xs font-normal text-muted">{formatPrice(Number(receipt.total_cost_lyd))}</p>
                    </td>
                    <td className="num">
                      <p className="font-semibold text-warning">المتبقي الإجمالي {formatPrice(due)}</p>
                      <p className="mt-1 text-xs">البضاعة: {formatPrice(paymentSummary.goodsDue)} متبقية</p>
                      <p className="text-xs">الشحن والتخليص: {formatPrice(paymentSummary.shippingDue)} متبقية</p>
                      <p className="mt-1 text-xs text-muted">دفعات غير مصنفة: {formatPrice(paymentSummary.unclassifiedPaid)}</p>
                      {paidBefore > 0 && (
                        <p className="mt-1 text-xs text-muted">
                          قبل النظام ({receipt.paid_before_system_type === "goods" ? "بضاعة" : receipt.paid_before_system_type === "shipping" ? "شحن وتخليص" : "غير مصنف"}): {formatPrice(paidBefore)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted">إجمالي المسدد: {formatPrice(paid)}</p>
                      {due > 0 && hasAdminPermission(current.profile?.admin_permissions, "shipments", "edit")
                        && hasAdminPermission(current.profile?.admin_permissions, "treasury", "view")
                        && <LinkButton href="/admin/treasury" variant="outline" size="sm" className="mt-2">تسجيل دفعة</LinkButton>}
                    </td>
                    <td>
                      {hasAdminPermission(current.profile?.admin_permissions, "shipments", "edit")
                        ? <ShipmentArrivalForm receiptId={receipt.id} today={today} />
                        : <span className="text-xs text-muted">تحتاج صلاحية تعديل الشحنات</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <p className="p-4 text-sm text-muted">لا توجد شحنات قيد الوصول. تسجيل الفاتورة لا يضيف الكميات إلى المخزون.</p>}
      </Panel>

      {hasAdminPermission(current.profile?.admin_permissions, "shipments", "export") && <Panel title="تصدير سجل الشحنات">
        <form action="/admin/accounting/purchases/export" method="get" className="flex flex-wrap items-end gap-3 p-4">
          <Field label="من تاريخ" htmlFor="shipment-export-from">
            <Input id="shipment-export-from" name="from" type="date" defaultValue={exportFrom} required dir="ltr" />
          </Field>
          <Field label="إلى تاريخ" htmlFor="shipment-export-to">
            <Input id="shipment-export-to" name="to" type="date" defaultValue={today} required dir="ltr" />
          </Field>
          <Button type="submit">تنزيل سجل CSV</Button>
          <p className="w-full text-xs text-muted">
            يشمل المورد والفاتورة والمنتج واللون والقطع والتكلفة الواصلة بالدولار والدينار والمخزون الحالي.
          </p>
        </form>
      </Panel>}

      <Panel title="البحث عن فاتورة شحن">
        <form action="/admin/accounting/purchases" method="get" className="flex flex-wrap items-end gap-3 p-4">
          <Field label="رقم الفاتورة أو اسم المورد" htmlFor="shipment-search">
            <Input
              id="shipment-search"
              name="q"
              type="search"
              defaultValue={rawQuery}
              maxLength={80}
              placeholder="اكتب رقم الفاتورة أو اسم المورد"
            />
          </Field>
          <Button type="submit" variant="outline">بحث</Button>
          {rawQuery && <LinkButton href="/admin/accounting/purchases" variant="ghost">مسح البحث</LinkButton>}
        </form>
      </Panel>

      <Panel title="آخر الشحنات وأرصدة الموردين">
        {(receipts ?? []).length ? (
          <Table>
            <thead>
              <tr>
                <th>الفاتورة / المورد</th>
                <th>تاريخ الوصول</th>
                <th>القطع المستلمة / المتاحة</th>
                <th>الإجمالي بالدولار والدينار</th>
                <th>المدفوع بالدولار والدينار</th>
                <th>المتبقي / تسجيل دفعة</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {(receipts ?? []).map((receipt) => {
                const paidSummary = paidByReceipt.get(receipt.id) ?? { lyd: 0, usd: 0, legacyLyd: 0 };
                const paidBefore = Number(receipt.paid_before_system_lyd ?? 0);
                const paid = paidSummary.lyd + paidBefore;
                const paymentSummary = summarizeSupplierPayments(receipt, paymentsByReceipt.get(receipt.id) ?? []);
                const due = paymentSummary.totalDue;
                const receiptItems = itemsByReceipt.get(receipt.id) ?? [];
                const receiptPayments = paymentsByReceipt.get(receipt.id) ?? [];
                const receiptRate = Number(receipt.exchange_rate ?? (
                  Number(receipt.total_cost_usd) > 0
                    ? Number(receipt.total_cost_lyd) / Number(receipt.total_cost_usd)
                    : 0
                ));
                const paidBeforeUsd = receiptRate > 0 ? paidBefore / receiptRate : 0;
                const exchangeDifference = receipt.total_cost_usd !== null && receiptRate > 0
                  ? receiptPayments.reduce((sum, payment) => payment.amount_usd !== null && payment.exchange_rate !== null
                    ? sum + Number(payment.amount_lyd) - Number(payment.amount_usd) * receiptRate
                    : sum, 0)
                  : null;
                const editLockReason = paymentsResponse?.error
                  ? null
                  : receiptEditLockReason(receipt.created_at, paidBefore > 0 || receiptPayments.length > 0);
                return (
                  <tr key={receipt.id}>
                    <td>
                      <p className="font-semibold">{receipt.invoice_ref || receipt.id.slice(0, 8)}</p>
                      <p className="text-xs text-muted">{supplierNames.get(receipt.supplier_id) ?? "مورد غير معروف"}</p>
                      {attachmentsByReceipt.get(receipt.id)?.map((attachment) => (
                        attachment.signedUrl ? (
                          <a
                            key={attachment.id}
                            href={attachment.signedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 block max-w-56 truncate text-xs font-medium text-primary-strong underline"
                          >
                            فتح الفاتورة الأصلية: {attachment.file_name}
                          </a>
                        ) : (
                          <span key={attachment.id} className="mt-1 block text-xs text-danger">تعذر فتح مرفق {attachment.file_name}</span>
                        )
                      ))}
                    </td>
                    <td className="whitespace-nowrap">{formatDate(receipt.arrived_on ?? receipt.received_on)}</td>
                    <td className="min-w-48">
                      {receiptItems.map((item) => (
                        <p key={item.id} className="text-xs leading-5">
                          <span>{item.product_name}</span>
                          {" × "}<bdi dir="ltr" className="num">{formatNumber(item.quantity)}</bdi>{" قطعة"}
                          <span className="text-muted">
                            {item.variant_id && currentVariantById.get(item.variant_id)
                              ? ` · ${currentVariantById.get(item.variant_id)?.color_name}`
                              : ""}
                            {" "}· متاح الآن {item.variant_id
                              ? currentVariantById.has(item.variant_id)
                                ? `${formatNumber(currentVariantById.get(item.variant_id)!.stock)} قطعة من اللون`
                                : "لون غير موجود"
                              : currentStockByProduct.has(item.product_id)
                                ? `${formatNumber(currentStockByProduct.get(item.product_id))} قطعة`
                                : "—"}
                          </span>
                          <span className="block text-muted">
                            من الفاتورة: {formatSupplierInvoiceAmount(
                              Number(item.supplier_unit_cost_original ?? item.unit_cost_usd ?? 0),
                              receipt.supplier_invoice_currency === "CNY" ? "CNY" : "USD",
                            )} للقطعة · {" "}
                            تكلفة القطعة بعد التوزيع: {item.landed_cost_usd !== null
                              ? <bdi dir="ltr">{formatUsdCost(Number(item.landed_cost_usd) / item.quantity)}</bdi>
                              : "—"} · {formatPrice(Number(item.landed_cost_lyd) / item.quantity)}
                          </span>
                        </p>
                      ))}
                    </td>
                    <td className="num font-semibold">
                      {receipt.total_cost_usd !== null ? (
                        <>
                          <p>{formatUsd(Number(receipt.total_cost_usd))}</p>
                          <p className="mt-1 text-xs font-normal text-muted">
                            فاتورة البضائع: {formatSupplierInvoiceAmount(
                              Number(receipt.supplier_invoice_total_original ?? receipt.goods_cost_usd ?? 0),
                              receipt.supplier_invoice_currency === "CNY" ? "CNY" : "USD",
                            )}
                            {receipt.supplier_invoice_currency === "CNY"
                              ? ` · 1$ = ${Number(receipt.supplier_invoice_fx_rate_cny_per_usd).toLocaleString("ar-LY")} يوان`
                              : ""}
                          </p>
                          <p className="mt-1 text-xs font-normal text-muted">
                            البضاعة {formatUsd(Number(receipt.goods_cost_usd ?? 0))} · الشحن {formatUsd(Number(receipt.shipping_cost_usd ?? 0))}
                            {Number(receipt.customs_cost_usd ?? 0) > 0
                              ? ` · الجمارك ${formatUsd(Number(receipt.customs_cost_usd))}`
                              : ""}
                          </p>
                          <p className="mt-1 text-xs font-normal text-muted">
                            {formatPrice(Number(receipt.total_cost_lyd))} · 1$ = {Number(receipt.exchange_rate ?? rate).toLocaleString("ar-LY")} د.ل
                          </p>
                        </>
                      ) : (
                        <>
                          <p>{formatPrice(Number(receipt.total_cost_lyd))}</p>
                          <p className="mt-1 text-xs font-normal text-muted">شحنة قديمة · ≈ {formatUsd(Number(receipt.total_cost_lyd) / rate)} بسعر اليوم</p>
                        </>
                      )}
                    </td>
                    <td className="num">
                      <p>{paidSummary.legacyLyd > 0 ? "≈ " : ""}{formatUsd(paidSummary.usd + (rate > 0 ? paidSummary.legacyLyd / rate : 0) + paidBeforeUsd)}</p>
                      <p className="mt-1 text-xs text-muted">{formatPrice(paid)} محول للدينار</p>
                      {paidBefore > 0 && (
                        <p className="mt-1 text-xs text-success">
                          قبل النظام ({receipt.paid_before_system_type === "goods" ? "بضاعة" : receipt.paid_before_system_type === "shipping" ? "شحن وتخليص" : "غير مصنف"}): {formatPrice(paidBefore)}
                        </p>
                      )}
                      <p className="mt-2 border-t border-border pt-2 text-xs leading-5">
                        البضاعة: سُدد {formatPrice(paymentSummary.goodsPaid)} · متبقٍ {formatPrice(paymentSummary.goodsDue)}
                        <br />
                        الشحن والتخليص: سُدد {formatPrice(paymentSummary.shippingPaid)} · متبقٍ {formatPrice(paymentSummary.shippingDue)}
                        <br />
                        دفعات غير مصنفة: {formatPrice(paymentSummary.unclassifiedPaid)}
                      </p>
                      {receiptPayments.length > 0 && (
                        <div className="mt-2 space-y-2 border-t border-border pt-2 text-start">
                          {receiptPayments.map((payment) => (
                            <div key={payment.id} className="text-xs leading-5">
                              <p className="font-medium">{formatDate(payment.paid_on)} · {payment.amount_usd === null ? formatPrice(Number(payment.amount_lyd)) : formatUsd(Number(payment.amount_usd))}</p>
                              <p className="text-muted">
                                {payment.payment_type === "goods" ? "البضاعة" : payment.payment_type === "shipping" ? "الشحن والتخليص" : "دفعة غير مصنفة"}
                                {" · "}
                                {formatPrice(Number(payment.amount_lyd))}
                                {payment.exchange_rate !== null ? ` · 1$ = ${Number(payment.exchange_rate).toLocaleString("ar-LY")} د.ل` : ""}
                                {payment.payment_method === "cash" ? " · نقداً" : " · تحويل مصرفي"}
                                {payment.bank_name ? ` · ${payment.bank_name}` : ""}
                              </p>
                              {payment.notes && <p className="text-muted">{payment.notes}</p>}
                            </div>
                          ))}
                        </div>
                      )}
                      {exchangeDifference !== null && Math.abs(exchangeDifference) >= 0.5 && (
                        <p className={`mt-2 text-xs font-semibold ${exchangeDifference > 0 ? "text-danger" : "text-success"}`}>
                          {exchangeDifference > 0 ? "خسارة صرف" : "ربح صرف"}: {formatPrice(Math.abs(exchangeDifference))}
                        </p>
                      )}
                    </td>
                    <td className="min-w-56">
                      {due > 0 ? (
                        <div className="flex flex-col gap-2">
                          <p className="num font-semibold text-warning">
                            {formatPrice(due)} <span className="text-xs font-normal">({formatUsd(rate > 0 ? due / rate : 0)} تقريباً)</span>
                          </p>
                          <p className="text-xs leading-5 text-muted">
                            البضاعة: {formatPrice(paymentSummary.goodsDue)} · الشحن والتخليص: {formatPrice(paymentSummary.shippingDue)}
                          </p>
                          {hasAdminPermission(current.profile?.admin_permissions, "shipments", "edit")
                            && hasAdminPermission(current.profile?.admin_permissions, "treasury", "view")
                            && <LinkButton href="/admin/treasury" variant="outline" size="sm">إصدار إيصال السداد</LinkButton>}
                        </div>
                      ) : <span className="text-xs text-success">مسددة بالكامل</span>}
                    </td>
                    <td>
                      {hasAdminPermission(current.profile?.admin_permissions, "shipments", "edit") && (
                        paymentsResponse?.error ? (
                          <span className="text-xs text-danger">تعذر التحقق من الدفعات؛ أوقفنا التعديل احتياطياً.</span>
                        ) : receipt.one_time_inventory_edit_used_at ? (
                          <span className="text-xs text-muted" role="status">تم استخدام التعديل الوحيد</span>
                        ) : editLockReason ? (
                          current.isOwner ? (
                            <LinkButton href={`/admin/accounting/purchases/${receipt.id}/edit`} variant="outline" size="sm">
                              تصحيح مالي مرة واحدة
                            </LinkButton>
                          ) : <span className="text-xs text-muted">التصحيح المالي متاح للمالك فقط</span>
                        ) : (
                          <LinkButton href={`/admin/accounting/purchases/${receipt.id}/edit`} variant="outline" size="sm">
                            تعديل الفاتورة مرة واحدة
                          </LinkButton>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <p className="p-4 text-sm text-muted">
            {query ? "لم نعثر على فاتورة تطابق البحث." : "لا توجد شحنات مسجلة. سجّل أول فاتورة لبدء تتبع المخزون والتكلفة."}
          </p>
        )}
        <Pagination
          page={page}
          pages={Math.max(1, Math.ceil((receiptCount ?? 0) / RECEIPTS_PAGE_SIZE))}
          basePath="/admin/accounting/purchases"
          searchParams={params}
        />
      </Panel>
    </div>
  );
}
