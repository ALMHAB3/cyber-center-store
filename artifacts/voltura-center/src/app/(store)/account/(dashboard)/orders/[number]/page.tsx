import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { getOrderById } from "@/lib/order-queries";
import { OrderDetails, StatusSteps } from "@/components/cart/order-details";

export const metadata: Metadata = { title: "تفاصيل الطلب", robots: { index: false } };

export default async function AccountOrderPage({ params }: PageProps<"/account/orders/[number]">) {
  const { number } = await params;
  const { user } = await requireUser(`/account/orders/${number}`);
  const own = await queryOne<{ id: string }>(
    `SELECT id FROM public.orders WHERE order_number = $1 AND user_id = $2 LIMIT 1`,
    [number, user.id],
  );
  if (!own) notFound();
  const order = await getOrderById(own.id);
  if (!order) notFound();

  return (
    <section className="flex flex-col gap-5">
      <Link href="/account" className="flex items-center gap-1 text-sm font-semibold text-primary-strong">
        <ChevronRight size={16} aria-hidden /> كل الطلبات
      </Link>
      <h1 className="num text-xl font-bold" dir="ltr" style={{ textAlign: "end" }}>
        {order.order_number}
      </h1>
      <div className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-5 sm:p-6">
        <StatusSteps status={order.status} />
        <OrderDetails order={order} />
      </div>
    </section>
  );
}
