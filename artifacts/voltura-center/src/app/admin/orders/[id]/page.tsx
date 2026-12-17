import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { deliveryNote, paymentMethods } from "@/lib/site";
import { formatDateTime, formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { customerWhatsAppLink, orderStatusMessage } from "@/lib/whatsapp";
import { vanexConfigured } from "@/lib/vanex";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { StatusBadge } from "@/components/cart/order-details";
import { OrderPaymentForm, OrderStatusForm, VanexButton } from "@/components/admin/order-actions";
import { WhatsAppIcon } from "@/components/ui/brand-icons";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "تفاصيل الطلب" };

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: order }, { data: orderCost }] = await Promise.all([
    supabase.from("orders").select("*, order_items(*, order_item_costs(unit_cost))").eq("id", id).maybeSingle(),
    supabase.from("order_costs").select("cost_total").eq("order_id", id).maybeSingle(),
  ]);
  if (!order) notFound();
  const costTotal = orderCost?.cost_total ?? 0;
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
        actions={<StatusBadge status={order.status} />}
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
                    <td>{i.product_name}</td>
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
              <div className="flex justify-between"><dt className="text-muted">خصم المنتجات</dt><dd>- {formatPrice(order.product_discount)}</dd></div>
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
                      <OrderPaymentForm id={order.id} method={order.payment_method} />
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
                    vanex_tracking: order.vanex_tracking,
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
              <OrderStatusForm id={order.id} status={order.status} tracking={order.vanex_tracking} />
              <VanexButton id={order.id} configured={vanexConfigured()} status={order.status} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
