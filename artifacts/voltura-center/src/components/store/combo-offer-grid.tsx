"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ShoppingCart } from "lucide-react";
import type { ComboOffer } from "@/lib/combo-offers";
import type { ProductCardData } from "@/lib/queries";
import { imageUrl } from "@/lib/images";
import { useCart } from "@/components/store/cart-provider";
import { useMoney } from "@/components/store/currency-provider";
import { Button } from "@/components/ui/button";
import { calculateQuantityOffer } from "@/lib/quantity-offers";

function ComboOfferCard({ offer }: { offer: ComboOffer }) {
  const { add, lines } = useCart();
  const money = useMoney();
  const [added, setAdded] = useState(false);
  const regularPrice = offer.items.reduce(
    (sum, item) =>
      sum + money.saleValue(item.product.sale_price, item.product.price_usd, item.product.discount_percent) * item.quantity,
    0,
  );
  const comboPrice = money.currency === "USD" ? offer.priceUsd : offer.priceLyd;
  const savings = Math.max(0, regularPrice - comboPrice);
  const canAdd = offer.items.every((item) => {
    const existing = lines.find((line) =>
      line.productId === item.productId && (line.variantId ?? null) === item.variantId,
    )?.quantity ?? 0;
    const available = item.variant?.stock ?? item.product.unassigned_stock;
    return existing + item.quantity <= 99 && existing + item.quantity <= available;
  });

  function addCombo() {
    if (!canAdd) return;
    for (const item of offer.items) {
      add(item.productId, item.quantity, { variantId: item.variantId, silent: true });
    }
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
            const image = item.variant?.image_path ?? item.product.image;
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
                  {item.variant && <p className="text-xs text-muted">{item.variant.color_name}</p>}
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
          <Button type="button" size="sm" onClick={addCombo} disabled={!canAdd} aria-live="polite">
            {added ? <Check size={16} aria-hidden /> : <ShoppingCart size={16} aria-hidden />}
            {added ? "أضيف إلى السلة" : canAdd ? "أضف الكومبو" : "الكمية غير متوفرة"}
          </Button>
        </div>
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
  const { add, lines } = useCart();
  const money = useMoney();
  const [added, setAdded] = useState(false);
  const quantity = product.quantity_offer_min_quantity ?? 0;
  const offerPriceUsd = product.quantity_offer_price_usd ?? 0;
  const totals = calculateQuantityOffer({
    quantity,
    salePriceLyd: product.sale_price,
    priceUsd: product.price_usd,
    discountPercent: product.discount_percent,
    offerQuantity: quantity,
    offerPriceUsd,
    rate: money.rate,
  });
  const offerPrice = money.currency === "USD" ? totals.totalUsd : totals.totalLyd;
  const savings = money.currency === "USD" ? totals.savingsUsd : totals.savingsLyd;
  const existing = lines.find((line) => line.productId === product.id && line.variantId === null)?.quantity ?? 0;
  const canAdd = !product.has_variants
    && quantity > 1
    && offerPriceUsd > 0
    && existing + quantity <= product.unassigned_stock
    && existing + quantity <= 99;

  function addOfferQuantity() {
    if (!canAdd) return;
    add(product.id, quantity, { variantId: null, silent: true });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2200);
  }

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
      <Link href={`/product/${product.slug}`} className="relative block aspect-[16/8] overflow-hidden bg-surface-2">
        {product.image && <Image src={imageUrl(product.image)!} alt={product.name} fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover" />}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary-strong">عرض كمية</span>
            <Link href={`/product/${product.slug}`} className="mt-2 block line-clamp-2 font-bold hover:text-primary-strong">{product.name}</Link>
          </div>
          {savings > 0 && (
            <span className="shrink-0 rounded-full bg-success/10 px-2.5 py-1 text-xs font-bold text-success">
              وفّر {money.format(savings)}
            </span>
          )}
        </div>
        <p className="text-sm text-muted">اشترِ {quantity} قطع من المنتج بسعر إجمالي خاص.</p>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
          <div className="num flex flex-col">
            <span className="text-xs text-muted">سعر المجموعة</span>
            <span className="text-lg font-extrabold text-sale">{money.format(offerPrice)}</span>
          </div>
          {product.has_variants ? (
            <Link
              href={`/product/${product.slug}`}
              className="inline-flex h-9 items-center justify-center rounded-xl bg-primary-strong px-3 text-sm font-semibold text-white hover:opacity-90"
            >
              اختر اللون
            </Link>
          ) : (
            <Button type="button" size="sm" onClick={addOfferQuantity} disabled={!canAdd} aria-live="polite">
              {added ? <Check size={16} aria-hidden /> : <ShoppingCart size={16} aria-hidden />}
              {added ? "أضيف إلى السلة" : canAdd ? `أضف ${quantity} للسلة` : "الكمية غير متوفرة"}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function ComboOfferGrid({
  offers,
  quantityOffers = [],
}: {
  offers: ComboOffer[];
  quantityOffers?: ProductCardData[];
}) {
  const [itemsPerPage, setItemsPerPage] = useState(1);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const entries = [
    ...offers.map((offer) => ({ type: "combo" as const, offer })),
    ...quantityOffers.map((product) => ({ type: "quantity" as const, product })),
  ];
  const pageCount = Math.max(1, Math.ceil(entries.length / itemsPerPage));
  const activePage = page % pageCount;
  const pages = Array.from({ length: pageCount }, (_, index) =>
    entries.slice(index * itemsPerPage, (index + 1) * itemsPerPage),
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

  if (!entries.length) return null;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="عروض الكومبو والكمية"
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
              {items.map((entry) => (
                <li
                  key={entry.type === "combo" ? `combo-${entry.offer.id}` : `quantity-${entry.product.id}`}
                  className="flex min-w-0"
                >
                  <div className="w-full">
                    {entry.type === "combo"
                      ? <ComboOfferCard offer={entry.offer} />
                      : <QuantityOfferCard product={entry.product} />}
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
                aria-label={`مجموعة العروض ${index + 1}`}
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
