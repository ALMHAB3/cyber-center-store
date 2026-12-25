import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import type { OrderSummary } from "@/lib/orders";
import { statusFlow } from "@/lib/orders";
import { deliveryNote, orderStatuses, paymentMethods } from "@/lib/site";
import { formatDateTime, formatPrice } from "@/lib/format";
import { formatUsd } from "@/lib/currency";
import { imageUrl } from "@/lib/images";
import { cn } from "@/lib/cn";

export function StatusBadge({ status }: { status: OrderSummary["status"] }) {
  const s = orderStatuses[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        s.tone === "success" && "bg-success/15 text-success",
        s.tone === "warning" && "bg-warning/15 text-warning",
        s.tone === "info" && "bg-info/15 text-info",
        s.tone === "danger" && "bg-danger/15 text-danger",
      )}
    >
      {s.label}
    </span>
  );
}

export function StatusSteps({ status }: { status: OrderSummary["status"] }) {
  if (status === "rejected" || status === "not_delivered") return <StatusBadge status={status} />;
  const current = statusFlow.indexOf(status);
  return (
    <ol className="grid grid-cols-5 gap-1 text-center text-[11px] sm:text-xs">
      {statusFlow.map((s, i) => (
        <li key={s} className="flex flex-col items-center gap-1.5">
          <span
            className={cn(
              "flex size-8 items-center justify-center rounded-full border-2",
              i <= current ? "border-primary-strong bg-ink text-primary" : "border-border text-muted",
            )}
          >
            {i < current ? <Check size={16} aria-hidden /> : <span className="num">{i + 1}</span>}
          </span>
          <span className={i <= current ? "font-semibold" : "text-muted"}>{orderStatuses[s].label}</span>
        </li>
      ))}
    </ol>
  );
}

export function OrderDetails({ order }: { order: OrderSummary }) {
  const usdItemsTotal = order.items.reduce((sum, item) => sum + (item.line_total_usd ?? 0), 0);
  const bundleDiscountUsd = order.bundle_discount_usd ?? 0;
  const bundleDiscountLyd = order.bundle_discount_lyd ?? 0;
  const usdCouponDiscount = Math.max(0, usdItemsTotal - bundleDiscountUsd - order.payment_total);
  const productOnlyDiscount = Math.max(0, order.product_discount - bundleDiscountLyd);
  return (
    <div className="flex flex-col gap-5">
      {order.status === "rejected" && order.rejection_reason && (
        <div className="rounded-xl border border-danger/20 bg-danger/10 p-3 text-sm text-danger">
          <strong>سبب رفض الطلب: </strong>{order.rejection_reason}
        </div>
      )}
      <ul className="flex flex-col divide-y divide-border">
        {order.items.map((item, i) => (
          <li key={i} className="flex items-center gap-3 py-3">
            <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-surface-2">
              {item.image && <Image src={imageUrl(item.image)!} alt="" fill sizes="56px" className="object-cover" />}
            </span>
            <span className="min-w-0 flex-1">
              {item.slug ? (
                <Link href={`/product/${item.slug}`} className="line-clamp-1 text-sm font-semibold hover:text-primary-strong">
                  {item.name}
                </Link>
              ) : (
                <span className="line-clamp-1 text-sm font-semibold">{item.name}</span>
              )}
              <span className="num block text-xs text-muted">
                {item.quantity} × {order.payment_currency === "USD"
                  ? formatUsd(item.unit_sale_price_usd)
                  : formatPrice(item.unit_sale_price)}
              </span>
            </span>
            <span className="num text-sm font-bold">
              {order.payment_currency === "USD" ? formatUsd(item.line_total_usd) : formatPrice(item.line_total)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="num flex flex-col gap-2 rounded-xl bg-surface-2 p-4 text-sm">
        {order.payment_currency === "USD" ? (
          <>
            <div className="flex justify-between">
              <dt className="text-muted">إجمالي المنتجات بعد عروضها</dt>
              <dd>{formatUsd(usdItemsTotal)}</dd>
            </div>
            {bundleDiscountUsd > 0 && (
              <div className="flex justify-between text-success">
                <dt>خصم الكومبو</dt>
                <dd>- {formatUsd(bundleDiscountUsd)}</dd>
              </div>
            )}
            {usdCouponDiscount > 0 && (
              <div className="flex justify-between text-success">
                <dt>خصم الكوبون</dt>
                <dd>- {formatUsd(usdCouponDiscount)}</dd>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex justify-between">
              <dt className="text-muted">المجموع</dt>
              <dd>{formatPrice(order.subtotal)}</dd>
            </div>
            {productOnlyDiscount > 0 && (
              <div className="flex justify-between text-success">
                <dt>خصم المنتجات</dt>
                <dd>- {formatPrice(productOnlyDiscount)}</dd>
              </div>
            )}
            {bundleDiscountLyd > 0 && (
              <div className="flex justify-between text-success">
                <dt>خصم الكومبو</dt>
                <dd>- {formatPrice(bundleDiscountLyd)}</dd>
              </div>
            )}
            {order.coupon_discount > 0 && (
              <div className="flex justify-between text-success">
                <dt>كود الخصم</dt>
                <dd>- {formatPrice(order.coupon_discount)}</dd>
              </div>
            )}
          </>
        )}
        <div className="flex flex-col gap-1">
          <dt className="text-muted">رسوم التوصيل إلى {order.city_name}</dt>
          <dd className={order.delivery_fee > 0 ? undefined : "text-xs font-semibold leading-5"}>{order.delivery_fee > 0 ? formatPrice(order.delivery_fee) : deliveryNote}</dd>
        </div>
        <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
          <dt>{order.payment_currency === "USD" ? "المطلوب بالدولار" : order.delivery_fee > 0 ? "الإجمالي" : "إجمالي المنتجات"}</dt>
          <dd>{order.payment_currency === "USD" ? formatUsd(order.payment_total) : formatPrice(order.payment_total)}</dd>
        </div>
      </dl>
      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">المستلم</dt>
          <dd className="font-semibold">{order.customer_name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">العنوان</dt>
          <dd className="font-semibold">
            {order.city_name}، {order.address}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">طريقة الدفع</dt>
          <dd className="font-semibold">
            {paymentMethods[order.payment_method].label} · {order.payment_currency}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">تاريخ الطلب</dt>
          <dd className="font-semibold">{formatDateTime(order.created_at)}</dd>
        </div>
      </dl>
      {order.tracking_provider === "vanex"
        && order.tracking_number
        && !order.tracking_number.includes("_PENDING:") && (
          <div className="rounded-xl border border-primary-strong/20 bg-primary/5 p-3">
            <p className="text-xs text-muted">رمز شحنة فانكس</p>
            <p className="num mt-1 font-bold" dir="ltr">{order.tracking_number}</p>
            <a href="https://vanex.ly/tracking" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-sm font-semibold text-primary-strong hover:underline">
              تتبع الشحنة على فانكس
            </a>
          </div>
        )}
    </div>
  );
}
