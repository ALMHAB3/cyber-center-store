import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { OrderSummary } from "@/lib/orders";
import { paymentMethods } from "@/lib/site";
import { customerOrderStatusContent, whatsappLink } from "@/lib/whatsapp";
import { OrderDetails, StatusSteps } from "@/components/cart/order-details";
import { PaymentInstructions } from "@/components/cart/payment-instructions";
import { WhatsAppRedirect } from "@/components/cart/whatsapp-redirect";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "تم استلام طلبك", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrderPage({ params, searchParams }: PageProps<"/order/[id]">) {
  const { id } = await params;
  const { new: isNew } = await searchParams;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_order_by_id", { p_order_id: id });
  if (!data) notFound();
  const order = data as unknown as OrderSummary;
  const statusContent = customerOrderStatusContent({
    ...order,
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      line_total: i.line_total,
      line_total_usd: i.line_total_usd,
    })),
  });
  const showPaymentInstructions = ["pending", "confirmed", "processing", "shipped"].includes(order.status);
  const showPaymentAccount = ["confirmed", "processing", "shipped"].includes(order.status);

  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 lg:px-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-success/15 text-success">
          <CircleCheck size={36} aria-hidden />
        </span>
         <h1 className="text-2xl font-bold sm:text-3xl">{statusContent.title}</h1>
        <p className="text-muted">
          رقم الطلب:{" "}
          <strong className="num rounded-lg bg-ink px-2.5 py-1 text-lg text-primary" dir="ltr">
            {order.order_number}
          </strong>
        </p>
        <p className="max-w-md text-sm leading-6 text-muted">{statusContent.description}</p>
        <WhatsAppRedirect
          href={whatsappLink(statusContent.message)}
          auto={isNew === "1" && order.status === "pending"}
          label={statusContent.buttonLabel}
        />
      </div>

      {order.payment_method !== "cash" && showPaymentInstructions && (
        <div className="mt-6 rounded-2xl border border-warning/30 bg-warning/10 p-4">
          <strong>{paymentMethods[order.payment_method].label}</strong>
          <PaymentInstructions method={order.payment_method} showAccount={showPaymentAccount} />
        </div>
      )}

      <section className="mt-6 flex flex-col gap-5 rounded-3xl border border-border bg-surface p-5 sm:p-6">
        <StatusSteps status={order.status} />
        <OrderDetails order={order} />
      </section>

      <div className="mt-6 flex justify-center gap-2">
        <LinkButton href="/products" variant="outline">
          متابعة التسوق
        </LinkButton>
        <LinkButton href="/track" variant="ghost">
          تتبع الطلب
        </LinkButton>
      </div>
    </div>
  );
}
