import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { deliveryNote, paymentMethods } from "@/lib/site";
import { formatDateTime, formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { customerWhatsAppLink, orderStatusMessage } from "@/lib/whatsapp";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { StatusBadge } from "@/components/cart/order-details";
import { OrderPaymentForm, OrderStatusForm } from "@/components/admin/order-actions";
import { CodxShipmentForm } from "@/components/admin/codx-shipment-form";
import { VanexShipmentForm } from "@/components/admin/vanex-shipment-form";
import { WhatsAppIcon } from "@/components/ui/brand-icons";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "تفاصيل الطلب" };

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const current = await requireAdminPermission("orders", "view");
  const { id } = await params;
  const supabase = await getAdminDataClient("orders");
  const [{ data: order }, { data: orderCost }] = await Promise.all([
    supabase.from("orders").select("*, order_items(*, order_item_costs(unit_cost))").eq("id", id).maybeSingle(),
    supabase.from("order_costs").select("cost_total").eq("order_id", id).maybeSingle(),
  ]);
  if (!order) notFound();
  const orderItemIds = order.order_items.map((item) => item.id);
  const productIds = [...new Set(order.order_items.map((item) => item.product_id).filter((productId): productId is number => productId !== null))];
  const [
    { data: warrantySerials, error: warrantySerialsError },
    { data: warrantyInvoice, error: warrantyInvoiceError },
    { data: warrantyProducts, error: warrantyProductsError },
  ] = await Promise.all([
    orderItemIds.length
      ? supabase.from("warranty_serials").select("order_item_id,serial_number").in("order_item_id", orderItemIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("warranty_invoices").select("id,invoice_number").eq("order_id", id).maybeSingle(),
    productIds.length
      ? supabase.from("products").select("id,warranty_months").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (warrantySerialsError || warrantyInvoiceError || warrantyProductsError) {
    return <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="alert">تعذر تحميل أرقام الضمان لهذا الطلب.</p>;
  }
  const serialsByOrderItem = new Map<number, string[]>();
  for (const serial of warrantySerials ?? []) {
    if (serial.order_item_id === null) continue;
    serialsByOrderItem.set(serial.order_item_id, [...(serialsByOrderItem.get(serial.order_item_id) ?? []), serial.serial_number]);
  }
  const warrantyMonthsByProduct = new Map((warrantyProducts ?? []).map((product) => [product.id, product.warranty_months]));
  const orderItemsForForm = order.order_items.map((item) => ({
    id: item.id,
    productName: item.product_name,
    quantity: item.quantity,
    warrantyMonths: item.product_id === null ? 0 : warrantyMonthsByProduct.get(item.product_id) ?? 0,
    serialNumbers: serialsByOrderItem.get(item.id) ?? [],
  }));
  const hasWarrantySerials = orderItemsForForm.length > 0
    && orderItemsForForm.every((item) => item.serialNumbers.length === item.quantity);
  const costTotal = orderCost?.cost_total ?? 0;
  const bundleDiscountLyd = order.bundle_discount_lyd ?? 0;
  const productDiscount = Math.max(0, order.product_discount - bundleDiscountLyd);
  const profit = order.subtotal - order.product_discount - order.coupon_discount - costTotal;
  const isTerminalStatus = ["rejected", "delivered", "not_delivered"].includes(order.status);

  return (
    <div>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-strong">
        <ChevronRight size={16} aria-hidden /> كل الطلبات
      </Link>
      <AdminPageHeader
        title={`الطلب ${order.order_number}`}
        description={formatDateTime(order.created_at)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={order.status} />
            {warrantyInvoice && (
              <Link href={`/admin/warranties/${warrantyInvoice.id}`} className={buttonClass("outline", "sm")}>
                فاتورة الضمان · {warrantyInvoice.invoice_number}
              </Link>
            )}
          </div>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="flex flex-col gap-6">
          <Panel title="المنتجات">
            <Table>
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>الكمية</th>
                  <th>السعر الأصلي</th>
                  <th>سعر البيع</th>
                  <th>التكلفة</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {order.order_items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <div>{i.product_name}</div>
                      {(serialsByOrderItem.get(i.id)?.length ?? 0) > 0 && (
                        <p className="mt-1 text-xs leading-5 text-muted" dir="ltr">
                          {serialsByOrderItem.get(i.id)?.join(" · ")}
                        </p>
                      )}
                    </td>
                    <td className="num">{i.quantity}</td>
                    <td className="num text-muted">{formatPrice(i.unit_price)}</td>
                    <td className="num">{formatPrice(i.unit_sale_price)}</td>
                    <td className="num text-muted">{formatPrice(i.order_item_costs?.unit_cost ?? 0)}</td>
                    <td className="num font-semibold">{formatPrice(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <dl className="num grid grid-cols-1 gap-2 border-t border-border p-4 text-sm sm:grid-cols-2">
              <div className="flex justify-between"><dt className="text-muted">المجموع قبل الخصم</dt><dd>{formatPrice(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">خصم المنتجات</dt><dd>- {formatPrice(productDiscount)}</dd></div>
              {bundleDiscountLyd > 0 && <div className="flex justify-between"><dt className="text-muted">خصم الكومبو</dt><dd>- {formatPrice(bundleDiscountLyd)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">كوبون {order.coupon_code ?? ""}</dt><dd>- {formatPrice(order.coupon_discount)}</dd></div>
              <div className="flex flex-col gap-1"><dt className="text-muted">رسوم التوصيل</dt><dd className={order.delivery_fee > 0 ? undefined : "text-xs leading-5"}>{order.delivery_fee > 0 ? formatPrice(order.delivery_fee) : deliveryNote}</dd></div>
              <div className="flex justify-between font-bold"><dt>الإجمالي المحاسبي بالدينار</dt><dd>{formatPrice(order.total)}</dd></div>
              <div className="flex justify-between font-bold text-primary-strong">
                <dt>المبلغ المطلوب من العميل ({order.payment_currency})</dt>
                <dd>{order.payment_currency === "USD" ? formatUsd(order.payment_total) : formatPrice(order.payment_total)}</dd>
              </div>
              <div className="flex justify-between font-bold text-success"><dt>ربح الطلب</dt><dd>{formatPrice(profit)}</dd></div>
            </dl>
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel title="العميل والتوصيل">
            <dl className="flex flex-col gap-3 p-4 text-sm">
              <div><dt className="text-xs text-muted">الاسم</dt><dd className="font-semibold">{order.customer_name}</dd></div>
              <div><dt className="text-xs text-muted">الهاتف</dt><dd className="num font-semibold" dir="ltr" style={{ textAlign: "end" }}>{order.phone}</dd></div>
              <div><dt className="text-xs text-muted">العنوان</dt><dd className="font-semibold">{order.city_name}، {order.address}</dd></div>
              <div><dt className="text-xs text-muted">الدفع</dt><dd className="font-semibold">{paymentMethods[order.payment_method].label} · {order.payment_currency}</dd></div>
              {order.payment_currency === "USD" && order.payment_exchange_rate_lyd !== null && (
                <div>
                  <dt className="text-xs text-muted">سعر الصرف وقت الطلب</dt>
                  <dd className="num font-semibold" dir="ltr">1 USD = {order.payment_exchange_rate_lyd.toFixed(4)} LYD</dd>
                </div>
              )}
              {(order.payment_method === "onepay" || order.payment_method === "lypay") && (
                <div className="rounded-xl border border-primary-strong/20 bg-primary/5 p-3">
                  <p className="text-xs text-muted">حساب التحويل: مصرف شمال أفريقيا</p>
                  {order.payment_received_at ? (
                    <p className="mt-1 text-sm font-semibold text-success">
                      تم تأكيد استلام التحويل · {formatDateTime(order.payment_received_at)}
                    </p>
                  ) : (
                    <div className="mt-2">
                      {hasAdminPermission(current.profile?.admin_permissions, "orders", "edit") && (
                        <OrderPaymentForm id={order.id} method={order.payment_method} />
                      )}
                    </div>
                  )}
                </div>
              )}
              {order.notes && <div><dt className="text-xs text-muted">ملاحظات</dt><dd>{order.notes}</dd></div>}
              {order.status === "rejected" && order.rejection_reason && (
                <div className="rounded-lg bg-danger/10 p-3 text-danger">
                  <dt className="text-xs">سبب الرفض</dt>
                  <dd className="font-semibold">{order.rejection_reason}</dd>
                </div>
              )}
              <div><dt className="text-xs text-muted">حساب العميل</dt><dd>{order.user_id ? "مسجّل" : "زائر"}</dd></div>
            </dl>
            {!isTerminalStatus && (
              <div className="border-t border-border p-4">
                <a
                  href={customerWhatsAppLink(order.phone, orderStatusMessage({
                    order_number: order.order_number,
                    payment_method: order.payment_method,
                    payment_currency: order.payment_currency,
                    payment_total: order.payment_total,
                    status: order.status,
                    tracking_number: order.tracking_number,
                    rejection_reason: order.rejection_reason,
                  }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass("whatsapp", "md", "w-full")}
                >
                  <WhatsAppIcon size={18} /> رسالة واتساب حسب حالة الطلب
                </a>
              </div>
            )}
          </Panel>
          <Panel title="تحديث الطلب">
            <div className="flex flex-col gap-5 p-4">
              {hasAdminPermission(current.profile?.admin_permissions, "orders", "edit") ? (
                <>
                  <OrderStatusForm id={order.id} status={order.status} trackingNumber={order.tracking_number} orderItems={orderItemsForForm} />
                </>
              ) : <p className="text-sm text-muted">حسابك يتيح مشاهدة الطلب فقط.</p>}
            </div>
          </Panel>
          {order.tracking_number?.includes("_PENDING:") && (
            <Panel title="تحقق من نتيجة إنشاء الشحنة">
              <p className="p-4 text-sm leading-6 text-warning">
                لم يتأكد النظام من نتيجة طلب إنشاء الشحنة. لا تعِد الإرسال. تحقق من لوحة شركة الشحن أولاً، ثم استبدل رقم الحجز الظاهر في خانة التتبع برقم الشحنة الحقيقي إن كانت قد أُنشئت.
              </p>
            </Panel>
          )}
          {order.status === "processing"
            && !order.tracking_number
            && hasAdminPermission(current.profile?.admin_permissions, "orders", "edit") && (
              <Panel title="إرسال الطلب إلى شركة الشحن">
                <div className="flex flex-col gap-6 p-4">
                  <section className="flex flex-col gap-3">
                    <h3 className="font-semibold">فانكس</h3>
                    <VanexShipmentForm orderId={order.id} />
                  </section>
                  <hr className="border-border" />
                  <section className="flex flex-col gap-3">
                    <h3 className="font-semibold">Codx</h3>
                    <CodxShipmentForm orderId={order.id} />
                  </section>
                </div>
              </Panel>
            )}
          {order.tracking_provider === "vanex"
            && order.tracking_number
            && !order.tracking_number.includes("_PENDING:") && (
              <Panel title="شحنة فانكس">
                <div className="flex flex-col gap-2 p-4">
                  <p className="text-xs text-muted">رمز الشحنة المحفوظ</p>
                  <p className="num font-bold" dir="ltr">{order.tracking_number}</p>
                  <a href="https://vanex.ly/tracking" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary-strong hover:underline">
                    فتح صفحة تتبع فانكس
                  </a>
                </div>
              </Panel>
            )}
        </div>
      </div>
    </div>
  );
}
