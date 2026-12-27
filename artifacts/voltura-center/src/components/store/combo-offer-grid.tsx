"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Check, ShoppingCart } from "lucide-react";
import type { ComboOffer } from "@/lib/combo-offers";
import type { ProductCardData } from "@/lib/queries";
import { imageUrl } from "@/lib/images";
import { useCart } from "@/components/store/cart-provider";
import { useMoney } from "@/components/store/currency-provider";
import { Button } from "@/components/ui/button";
import { lydFromUsd, usdAfterDiscount } from "@/lib/currency";

function ComboOfferCard({ offer }: { offer: ComboOffer }) {
  const { addMany, lines } = useCart();
  const money = useMoney();
  const [added, setAdded] = useState(false);
  const regularPrice = offer.items.reduce(
    (sum, item) =>
      sum + money.saleValue(item.product.sale_price, item.product.price_usd, item.product.discount_percent) * item.quantity,
    0,
  );
  const comboPrice = money.currency === "USD" ? offer.priceUsd : offer.priceLyd;
  const savings = Math.max(0, regularPrice - comboPrice);
  const hasVariantProducts = offer.items.some((item) => item.product.variants.length > 0);
  const canChooseCombo = offer.items.every((item) => {
    const existing = lines
      .filter((line) => line.productId === item.productId)
      .reduce((sum, line) => sum + line.quantity, 0);
    const available = item.product.variants.length
      ? item.product.variants.reduce((sum, variant) => sum + variant.stock, 0)
      : item.product.unassigned_stock;
    return existing + item.quantity <= 99 && existing + item.quantity <= available;
  });

  function addCombo() {
    if (!canChooseCombo) return;
    addMany(offer.items.map((item) => ({ productId: item.productId, quantity: item.quantity })), { silent: true });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2200);
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="line-clamp-2 font-bold">{offer.name}</h3>
            {offer.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{offer.description}</p>}
          </div>
          {savings > 0 && (
            <span className="shrink-0 rounded-full bg-success/10 px-2.5 py-1 text-xs font-bold text-success">
              توفيرك {money.format(savings)}
            </span>
          )}
        </div>

        <ul className="flex flex-col divide-y divide-border">
          {offer.items.map((item) => {
            const image = item.product.image;
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <Link
                  href={`/product/${item.product.slug}`}
                  className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-surface-2"
                  aria-label={`عرض ${item.product.name}`}
                >
                  {image && <Image src={imageUrl(image)!} alt="" fill sizes="48px" className="object-cover" />}
                </Link>
                <div className="min-w-0 flex-1">
                  <Link href={`/product/${item.product.slug}`} className="line-clamp-1 text-sm font-semibold hover:text-primary-strong">
                    {item.product.name}
                  </Link>
                  {item.product.variants.length > 0 && (
                    <p className="text-xs text-muted">تختار اللون من السلة</p>
                  )}
                </div>
                <span className="num shrink-0 text-sm font-bold">× {item.quantity}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-auto border-t border-border bg-surface-2/60 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="num flex flex-col">
            {regularPrice > comboPrice && <span className="text-xs text-muted line-through">{money.format(regularPrice)}</span>}
            <span className="text-lg font-extrabold text-sale">{money.format(comboPrice)}</span>
          </div>
          <Button type="button" size="sm" onClick={addCombo} disabled={!canChooseCombo || added} aria-live="polite">
            {added ? <Check size={16} aria-hidden /> : <ShoppingCart size={16} aria-hidden />}
            {added ? "أضيف الكومبو إلى السلة" : canChooseCombo ? "أضف الكومبو إلى السلة" : "الكمية غير متوفرة"}
          </Button>
        </div>
        {offer.items.some((item) => item.product.variants.length > 0) && (
          <p className="mt-2 text-xs text-muted">بعد الإضافة، اختر لون كل قطعة من السلة بشكل مستقل؛ لن ينتقل لون قطعة إلى باقي الكومبو.</p>
        )}
        {savings > 0 && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-success/10 px-3 py-2 text-sm text-success">
            <span className="font-semibold">وفّرت عند شراء الكومبو</span>
            <span className="num font-extrabold">{money.format(savings)}</span>
          </div>
        )}
      </div>

    </article>
  );
}

function QuantityOfferCard({ product }: { product: ProductCardData }) {
  const money = useMoney();
  const offers = product.quantity_offer_tiers;

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
      <Link href={`/product/${product.slug}`} className="relative block aspect-[16/10] overflow-hidden bg-surface-2">
        {product.image && <Image src={imageUrl(product.image)!} alt={product.name} fill sizes="(max-width: 640px) 100vw, 50vw" className="object-contain p-3" />}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary-strong">عرض الكمية</span>
            <Link href={`/product/${product.slug}`} className="mt-2 block line-clamp-2 font-bold hover:text-primary-strong">{product.name}</Link>
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3">
          {offers.map((offer) => {
            const regular = money.currency === "USD"
              ? usdAfterDiscount(product.price_usd, product.discount_percent) * offer.quantity
              : product.sale_price * offer.quantity;
            const discounted = money.currency === "USD" ? offer.priceUsd : lydFromUsd(offer.priceUsd, money.rate);
            return (
              <div key={offer.quantity} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold">اشترِ {offer.quantity} قطع</span>
                <span className="num flex items-center gap-2">
                  <s className="text-xs text-muted">{money.format(regular)}</s>
                  <strong className="text-sale">{money.format(discounted)}</strong>
                  <span className="text-xs font-semibold text-success">
                    توفير {money.format(Math.max(0, regular - discounted))}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-auto border-t border-border pt-3">
          <Link
            href={`/product/${product.slug}`}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-primary-strong px-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <ShoppingCart size={16} aria-hidden />
            اختر الكمية وأضف للسلة
          </Link>
        </div>
      </div>
    </article>
  );
}

function OfferCarousel<T,>({
  items,
  ariaLabel,
  getKey,
  renderItem,
}: {
  items: T[];
  ariaLabel: string;
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}) {
  const [itemsPerPage, setItemsPerPage] = useState(1);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const pageCount = Math.max(1, Math.ceil(items.length / itemsPerPage));
  const activePage = page % pageCount;
  const pages = Array.from({ length: pageCount }, (_, index) =>
    items.slice(index * itemsPerPage, (index + 1) * itemsPerPage),
  );

  useEffect(() => {
    const updateItemsPerPage = () => {
      setItemsPerPage(
        window.matchMedia("(min-width: 1280px)").matches
          ? 3
          : window.matchMedia("(min-width: 640px)").matches
            ? 2
            : 1,
      );
    };
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(motionQuery.matches);

    updateItemsPerPage();
    updateMotionPreference();
    window.addEventListener("resize", updateItemsPerPage);
    motionQuery.addEventListener("change", updateMotionPreference);
    return () => {
      window.removeEventListener("resize", updateItemsPerPage);
      motionQuery.removeEventListener("change", updateMotionPreference);
    };
  }, []);

  useEffect(() => {
    if (paused || reducedMotion || pageCount < 2) return;
    const timer = window.setInterval(() => setPage((current) => (current + 1) % pageCount), 6000);
    return () => window.clearInterval(timer);
  }, [pageCount, paused, reducedMotion]);

  function goToPage(nextPage: number) {
    setPage((nextPage + pageCount) % pageCount);
  }

  if (!items.length) return null;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      onTouchStart={(event) => {
        setPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX;
        touchStartX.current = null;
        if (startX !== null && endX !== undefined && Math.abs(endX - startX) >= 40) {
          goToPage(activePage + (endX < startX ? 1 : -1));
        }
        setPaused(false);
      }}
      onTouchCancel={() => {
        touchStartX.current = null;
        setPaused(false);
      }}
    >
      <div className="overflow-hidden" aria-live="off">
        <div
          className="flex transition-transform duration-700 ease-in-out"
          dir="ltr"
          style={{ transform: `translateX(-${activePage * 100}%)` }}
        >
          {pages.map((items, pageIndex) => (
            <ul
              key={pageIndex}
              dir="rtl"
              aria-label={`مجموعة ${pageIndex + 1} من ${pageCount}`}
              aria-hidden={pageIndex !== activePage}
              inert={pageIndex !== activePage}
              className="grid w-full shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {items.map((item) => (
                <li
                  key={getKey(item)}
                  className="flex min-w-0"
                >
                  <div className="w-full">
                    {renderItem(item)}
                  </div>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      {pageCount > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3" dir="rtl">
          <div className="flex items-center gap-1.5">
            {pages.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`${ariaLabel} · المجموعة ${index + 1}`}
                aria-current={index === activePage}
                onClick={() => goToPage(index)}
                className={`h-1.5 rounded-full transition-all ${index === activePage ? "w-6 bg-primary-strong" : "w-1.5 bg-border hover:bg-muted"}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ComboOfferGrid({ offers }: { offers: ComboOffer[] }) {
  return (
    <OfferCarousel
      items={offers}
      ariaLabel="عروض الكومبو"
      getKey={(offer) => `combo-${offer.id}`}
      renderItem={(offer) => <ComboOfferCard offer={offer} />}
    />
  );
}

export function QuantityOfferGrid({ products }: { products: ProductCardData[] }) {
  return (
    <OfferCarousel
      items={products}
      ariaLabel="عروض الكمية"
      getKey={(product) => `quantity-${product.id}`}
      renderItem={(product) => <QuantityOfferCard product={product} />}
    />
  );
}
