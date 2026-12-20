import type { Metadata } from "next";
import { ComingSoonProducts } from "@/components/home/coming-soon-products";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { getComingSoonProducts } from "@/lib/queries";

export const metadata: Metadata = {
  title: "قادم قريباً",
  description: "تعرّف على المنتجات التي ستتوفر قريباً في فولتورا سنتر.",
  alternates: { canonical: "/coming-soon" },
};

export default async function ComingSoonPage() {
  const products = await getComingSoonProducts(1000);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-5 lg:px-6">
      <Breadcrumbs items={[{ label: "قادم قريباً" }]} />
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold tracking-wide text-primary-strong">
          منتجات ستتوفر قريباً
        </p>
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
          كل المنتجات القادمة
        </h1>
      </div>
      {products.length > 0 ? (
        <ComingSoonProducts products={products} />
      ) : (
        <p className="rounded-2xl border border-border bg-surface p-6 text-center text-muted">
          لا توجد منتجات قادمة حالياً.
        </p>
      )}
    </div>
  );
}
