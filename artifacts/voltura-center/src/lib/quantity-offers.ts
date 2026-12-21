import { usdAfterDiscount, lydFromUsd } from "./currency";

export type QuantityOfferInput = {
  quantity: number;
  salePriceLyd: number;
  priceUsd: number;
  discountPercent: number;
  offerQuantity: number | null;
  offerPriceUsd: number | null;
  rate: number;
};

export type QuantityOfferTotals = {
  totalLyd: number;
  totalUsd: number;
  savingsLyd: number;
  savingsUsd: number;
  bundleCount: number;
};

export function calculateQuantityOffer(input: QuantityOfferInput): QuantityOfferTotals {
  const regularUnitUsd = usdAfterDiscount(input.priceUsd, input.discountPercent);
  const regularLyd = input.salePriceLyd * input.quantity;
  const regularUsd = regularUnitUsd * input.quantity;
  const offerQuantity = input.offerQuantity ?? 0;
  const offerPriceUsd = input.offerPriceUsd ?? 0;

  if (offerQuantity < 2 || offerPriceUsd <= 0 || input.quantity < offerQuantity || input.rate <= 0) {
    return {
      totalLyd: regularLyd,
      totalUsd: regularUsd,
      savingsLyd: 0,
      savingsUsd: 0,
      bundleCount: 0,
    };
  }

  const bundleCount = Math.floor(input.quantity / offerQuantity);
  const remainder = input.quantity % offerQuantity;
  const totalUsd = bundleCount * offerPriceUsd + remainder * regularUnitUsd;
  const totalLyd = bundleCount * lydFromUsd(offerPriceUsd, input.rate) + remainder * input.salePriceLyd;

  return {
    totalLyd,
    totalUsd,
    savingsLyd: Math.max(0, regularLyd - totalLyd),
    savingsUsd: Math.max(0, regularUsd - totalUsd),
    bundleCount,
  };
}
