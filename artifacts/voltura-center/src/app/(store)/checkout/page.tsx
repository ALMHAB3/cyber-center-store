import type { Metadata } from "next";
import { getCities } from "@/lib/queries";
import { getCurrentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { CheckoutForm } from "@/components/cart/checkout-form";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";

export const metadata: Metadata = { title: "إتمام الطلب", robots: { index: false } };

export default async function CheckoutPage() {
  const [cities, current] = await Promise.all([getCities(), getCurrentUser()]);
  const addresses = current ? await loadAddresses(current.user.id) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-5 lg:px-6">
      <Breadcrumbs items={[{ label: "السلة", href: "/cart" }, { label: "إتمام الطلب" }]} />
      <h1 className="mb-5 text-2xl font-bold sm:text-3xl">إتمام الطلب</h1>
      <CheckoutForm
        cities={cities}
        addresses={addresses}
        defaults={{ name: current?.profile?.full_name ?? "", phone: current?.profile?.phone ?? "" }}
      />
    </div>
  );
}

async function loadAddresses(userId: string) {
  return query<{
    id: number;
    label: string;
    recipient_name: string;
    phone: string;
    city_id: number;
    details: string;
    is_default: boolean;
  }>(
    `SELECT id, label, recipient_name, phone, city_id, details, is_default
     FROM public.addresses
     WHERE user_id = $1
     ORDER BY is_default DESC, id DESC`,
    [userId],
  );
}
