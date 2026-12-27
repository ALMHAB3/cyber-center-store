"use client";

import { useMoney } from "@/components/store/currency-provider";
import { lydFromUsd, usdAfterDiscount } from "@/lib/currency";
import type { QuantityOfferTier } from "@/lib/quantity-offers";

export function QuantityOfferNotice({
  offers,
  priceUsd,
  salePriceLyd,
  discountPercent,
}: {
  offers: QuantityOfferTier[];
  priceUsd: number;
  salePriceLyd: number;
  discountPercent: number;
}) {
  const money = useMoney();
  if (money.currency === "LYD" && money.rate <= 0) return null;

  return (
    <div className="rounded-2xl border border-success/25 bg-success/10 px-4 py-3 text-sm">
      <p className="font-bold text-success">عروض شراء عدة قطع</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {offers.map((offer) => {
          const offerPriceLyd = lydFromUsd(offer.priceUsd, money.rate);
          const regularUsd = usdAfterDiscount(priceUsd, discountPercent) * offer.quantity;
          const regularLyd = salePriceLyd * offer.quantity;
          const original = money.currency === "USD" ? regularUsd : regularLyd;
          const discounted = money.currency === "USD" ? offer.priceUsd : offerPriceLyd;
          return (
            <li key={offer.quantity} className="flex flex-wrap items-center justify-between gap-x-3">
              <span>عند شراء {offer.quantity} قطع</span>
              <span className="num flex items-center gap-2">
                <s className="text-muted">{money.format(original)}</s>
                <strong>{money.format(discounted)}</strong>
                <span className="text-xs text-success">وفّر {money.format(Math.max(0, original - discounted))}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
