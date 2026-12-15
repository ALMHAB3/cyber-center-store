import type { Metadata } from "next";
import { getCities } from "@/lib/queries";
import { CheckoutForm } from "@/components/cart/checkout-form";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";

export const metadata: Metadata = { title: "إتمام الطلب", robots: { index: false } };

export default async function CheckoutPage() {
  const cities = await getCities();

  return (
    <div className="mx-auto max-w-6xl px-4 pt-5 lg:px-6">
      <Breadcrumbs items={[{ label: "السلة", href: "/cart" }, { label: "إتمام الطلب" }]} />
      <h1 className="mb-5 text-2xl font-bold sm:text-3xl">إتمام الطلب</h1>
      <CheckoutForm
        cities={cities}
        defaults={{ name: "", phone: "" }}
      />
    </div>
  );
}
