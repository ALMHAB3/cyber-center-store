import type { Metadata } from "next";
import { ProductListing } from "@/components/listing/product-listing";
import { ComboOfferGrid, QuantityOfferGrid } from "@/components/store/combo-offer-grid";
import { SectionHeader } from "@/components/ui/section-header";
import { getComboOffers, getQuantityOfferProducts } from "@/lib/queries";

export const metadata: Metadata = {
  title: "العروض",
  description: "خصومات حقيقية لفترة محدودة على لابتوبات وهواتف وشاشات وإكسسوارات في فولتورا سنتر.",
  alternates: { canonical: "/offers" },
};

export default async function OffersPage({ searchParams }: PageProps<"/offers">) {
  const [combos, quantityOffers] = await Promise.all([getComboOffers(), getQuantityOfferProducts(6)]);
  return (
    <>
      <div className="mx-auto mt-5 flex max-w-7xl flex-col gap-8 px-4 lg:px-6">
        {combos.length > 0 && (
          <section id="combo-offers" className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
            <SectionHeader eyebrow="منتجات مجتمعة بسعر أقل" title="عروض الكومبو" />
            <ComboOfferGrid offers={combos} />
          </section>
        )}
        {quantityOffers.length > 0 && (
          <section id="quantity-offers" className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
            <SectionHeader eyebrow="اشترِ أكثر ووفر أكثر" title="عروض الكمية" />
            <QuantityOfferGrid products={quantityOffers} />
          </section>
        )}
        <section id="discount-offers">
          <ProductListing
            basePath="/offers"
            title="عروض التخفيض"
            description="خصومات على منتجات محددة لفترة محدودة."
            crumbs={[{ label: "العروض" }]}
            searchParams={await searchParams}
            forceOffers
          />
        </section>
      </div>
    </>
  );
}
