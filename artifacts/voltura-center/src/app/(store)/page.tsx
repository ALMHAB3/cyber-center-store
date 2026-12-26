import { Flame } from "lucide-react";
import { getBanners, getBrands, getCategories, getComboOffers, getComingSoonProducts, getNextOfferEnd, getProductCards, getQuantityOfferProducts } from "@/lib/queries";
import { HeroSlider } from "@/components/home/hero-slider";
import { CategoryGrid } from "@/components/home/category-grid";
import { Features } from "@/components/home/features";
import { BrandStrip } from "@/components/home/brand-strip";
import { ProductGrid } from "@/components/store/product-card";
import { ComboOfferGrid, QuantityOfferGrid } from "@/components/store/combo-offer-grid";
import { SectionHeader } from "@/components/ui/section-header";
import { Countdown } from "@/components/ui/countdown";
import { ComingSoonProducts } from "@/components/home/coming-soon-products";
import { site } from "@/lib/site";
import { jsonLd } from "@/lib/json-ld";

export default async function HomePage() {
  const [banners, categories, brands, offers, latest, bestsellers, featured, offerEnd, combos, quantityOffers, comingSoon] = await Promise.all([
    getBanners(),
    getCategories(),
    getBrands(),
    getProductCards("offers", 4),
    getProductCards("latest", 8),
    getProductCards("bestsellers", 8),
    getProductCards("featured", 8),
    getNextOfferEnd(),
    getComboOffers(),
    getQuantityOfferProducts(6),
    getComingSoonProducts(),
  ]);

  const storeJsonLd = {
    "@context": "https://schema.org",
    "@type": "ElectronicsStore",
    name: site.name,
    alternateName: site.nameAr,
    url: site.url,
    telephone: site.phoneIntl || undefined,
    email: site.email || undefined,
    address: { "@type": "PostalAddress", addressCountry: "LY" },
    sameAs: [site.social.instagram, site.social.facebook, site.social.tiktok].filter(Boolean),
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 pt-4 sm:gap-14 sm:pt-6 lg:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(storeJsonLd) }} />
      <h1 className="sr-only">{site.nameAr}: {site.tagline}</h1>

      <HeroSlider banners={banners} />

      {combos.length > 0 && (
        <section id="combo-offers" className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
          <SectionHeader
            eyebrow="منتجات مجتمعة بسعر أقل"
            title="عروض الكومبو"
            href="/offers#combo-offers"
            linkLabel="كل عروض الكومبو"
          />
          <ComboOfferGrid offers={combos} />
        </section>
      )}

      {quantityOffers.length > 0 && (
        <section id="quantity-offers" className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
          <SectionHeader
            eyebrow="اشترِ أكثر ووفر أكثر"
            title="عروض الكمية"
            href="/offers#quantity-offers"
            linkLabel="كل عروض الكمية"
          />
          <QuantityOfferGrid products={quantityOffers} />
        </section>
      )}

      <section>
        <SectionHeader eyebrow="تسوّق حسب القسم" title="الأقسام" href="/products" linkLabel="كل المنتجات" />
        <CategoryGrid categories={categories} />
      </section>

      {offers.length > 0 && (
        <section className="rounded-3xl border border-border bg-surface p-4 sm:p-6">
          <SectionHeader
            eyebrow="لفترة محدودة"
            title="عروض التخفيض"
            href="/offers#discount-offers"
            aside={offerEnd ? <Countdown endsAt={offerEnd} className="hidden sm:flex" /> : null}
          />
          {offerEnd && (
            <div className="-mt-2 mb-4 flex items-center gap-2 text-sm text-muted sm:hidden">
              <Flame size={16} className="text-sale" aria-hidden />
              ينتهي العرض خلال <Countdown endsAt={offerEnd} compact className="font-bold text-foreground" />
            </div>
          )}
          <ProductGrid products={offers} />
        </section>
      )}

      {latest.length > 0 ? (
        <section>
          <SectionHeader eyebrow="وصل حديثاً" title="أحدث المنتجات" href="/products" />
          <ProductGrid products={latest} />
        </section>
      ) : (
        <section className="rounded-3xl border border-dashed border-border bg-surface px-6 py-12 text-center">
          <h2 className="text-xl font-bold">منتجاتنا في الطريق</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            نجهّز المتجر الآن. تواصل معنا على واتساب لتسأل عن أي جهاز أو قطعة تبحث عنها.
          </p>
        </section>
      )}

      {bestsellers.length > 0 && (
        <section>
          <SectionHeader eyebrow="الأكثر مبيعاً" title="المنتجات الأكثر طلباً" href="/products?sort=popular" />
          <ProductGrid products={bestsellers} />
        </section>
      )}

      {featured.length > 0 && (
        <section>
          <SectionHeader eyebrow="مختارة لك" title="منتجات مميزة" href="/products?sort=popular" />
          <ProductGrid products={featured} />
        </section>
      )}

      <Features />

      {brands.length > 0 && (
        <section>
          <SectionHeader title="العلامات التجارية" />
          <BrandStrip brands={brands} />
        </section>
      )}

      {comingSoon.length > 0 && (
        <section>
          <SectionHeader
            eyebrow="منتجات ستتوفر قريباً"
            title="قادم قريباً"
            href="/coming-soon"
          />
          <ComingSoonProducts products={comingSoon} />
        </section>
      )}
    </div>
  );
}
