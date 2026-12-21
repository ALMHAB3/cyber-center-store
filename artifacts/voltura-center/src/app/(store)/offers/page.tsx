import type { Metadata } from "next";
import { ProductListing } from "@/components/listing/product-listing";
import { ComboOfferGrid } from "@/components/store/combo-offer-grid";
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
      {(combos.length > 0 || quantityOffers.length > 0) && (
        <section className="mx-auto mt-5 max-w-7xl px-4 lg:px-6">
          <SectionHeader eyebrow="كومبو وخصومات عند شراء كمية" title="عروض الكومبو والكمية" />
          <ComboOfferGrid offers={combos} quantityOffers={quantityOffers} />
        </section>
      )}
      <ProductListing
        basePath="/offers"
        title="العروض والتخفيضات"
        description="أسعار مخفّضة لفترة محدودة، والكمية محدودة."
        crumbs={[{ label: "العروض" }]}
        searchParams={await searchParams}
        forceOffers
      />
    </>
  );
}
