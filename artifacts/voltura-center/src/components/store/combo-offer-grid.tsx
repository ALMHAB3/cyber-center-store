"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Check, ShoppingCart } from "lucide-react";
import type { ComboOffer } from "@/lib/combo-offers";
import { imageUrl } from "@/lib/images";
import { useCart } from "@/components/store/cart-provider";
import { useMoney } from "@/components/store/currency-provider";
import { Button } from "@/components/ui/button";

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

export function ComboOfferGrid({ offers }: { offers: ComboOffer[] }) {
  if (!offers.length) return null;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {offers.map((offer) => <ComboOfferCard key={offer.id} offer={offer} />)}
    </div>
  );
}
