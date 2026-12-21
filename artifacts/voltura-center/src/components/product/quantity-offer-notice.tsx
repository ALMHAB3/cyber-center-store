"use client";

import { useMoney } from "@/components/store/currency-provider";
import { formatPrice } from "@/lib/format";
import { formatUsd, lydFromUsd, usdAfterDiscount } from "@/lib/currency";

export function QuantityOfferNotice({
  quantity,
  offerPriceUsd,
  priceUsd,
  salePriceLyd,
  discountPercent,
}: {
  quantity: number;
  offerPriceUsd: number;
  priceUsd: number;
  salePriceLyd: number;
  discountPercent: number;
}) {
  const money = useMoney();
  const offerPriceLyd = lydFromUsd(offerPriceUsd, money.rate);
  const regularUsd = usdAfterDiscount(priceUsd, discountPercent) * quantity;
  const regularLyd = salePriceLyd * quantity;
  const savings = money.currency === "USD" ? regularUsd - offerPriceUsd : regularLyd - offerPriceLyd;
  if (money.currency === "LYD" && money.rate <= 0) return null;

  return (
    <div className="rounded-2xl border border-success/25 bg-success/10 px-4 py-3 text-sm">
      <p className="font-bold text-success">عرض الكمية</p>
      <p className="mt-1">
        عند شراء {quantity} قطع يصبح إجماليها{" "}
        <strong className="num">{money.currency === "USD" ? formatUsd(offerPriceUsd) : formatPrice(offerPriceLyd)}</strong>
      </p>
      {savings > 0 && <p className="mt-1 text-xs text-success">وفّر {money.format(savings)}</p>}
    </div>
  );
}
