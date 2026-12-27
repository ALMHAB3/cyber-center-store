import { usdAfterDiscount, lydFromUsd } from "./currency";
import { calculateTieredQuantityTotals } from "./quantity-offers-core.mjs";

export type QuantityOfferTier = {
  quantity: number;
  priceUsd: number;
};

export type QuantityOfferInput = {
  quantity: number;
  salePriceLyd: number;
  priceUsd: number;
  discountPercent: number;
  offers: QuantityOfferTier[];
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
  const offers = input.offers.filter((offer) =>
    Number.isInteger(offer.quantity)
    && offer.quantity >= 2
    && Number.isFinite(offer.priceUsd)
    && offer.priceUsd > 0,
  );

  if (offers.length === 0 || input.rate <= 0) {
    return {
      totalLyd: regularLyd,
      totalUsd: regularUsd,
      savingsLyd: 0,
      savingsUsd: 0,
      bundleCount: 0,
    };
  }

  return calculateTieredQuantityTotals({
    quantity: input.quantity,
    regularUnitLyd: input.salePriceLyd,
    regularUnitUsd,
    offers: offers.map((offer) => ({
      ...offer,
      priceLyd: lydFromUsd(offer.priceUsd, input.rate),
    })),
  });
}
