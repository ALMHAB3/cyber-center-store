import { usdAfterDiscount } from "@/lib/currency";

export type ComboProduct = {
  id: number;
  name: string;
  slug: string;
  price: number;
  sale_price: number;
  price_usd: number;
  discount_percent: number;
  image: string | null;
  stock: number;
  unassigned_stock: number;
  has_variants: boolean;
  variants: { id: number; color_name: string; color_hex: string; image_path: string; stock: number }[];
};

export type ComboOfferItem = {
  id: number;
  productId: number;
  variantId: number | null;
  quantity: number;
  product: ComboProduct;
};

export type ComboOffer = {
  id: number;
  name: string;
  description: string | null;
  priceLyd: number;
  priceUsd: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  items: ComboOfferItem[];
};

export type ComboCartLine = {
  productId: number;
  variantId: number | null;
  quantity: number;
  salePriceLyd: number;
  priceUsd: number;
  discountPercent: number;
};

export type AppliedCombo = {
  offerId: number;
  name: string;
  sets: number;
  savings: number;
};

const lineKey = (productId: number, variantId: number | null) => `${productId}:${variantId ?? 0}`;
const roundUsd = (value: number) => Math.round(value * 100) / 100;

/** Deterministic, non-stacking combo matching shared by cart previews and checkout totals. */
export function calculateComboSavings(
  offers: ComboOffer[],
  cartLines: ComboCartLine[],
  currency: "LYD" | "USD",
): { savings: number; applied: AppliedCombo[] } {
  const available = new Map<string, number>();
  for (const line of cartLines) {
    const key = lineKey(line.productId, line.variantId);
    available.set(key, (available.get(key) ?? 0) + Math.max(0, line.quantity));
  }

  const candidates = offers
    .filter((offer) => offer.isActive && offer.items.length >= 2)
    .map((offer) => {
      const regularSet = offer.items.reduce((sum, item) => {
        const unitPrice = currency === "USD"
          ? usdAfterDiscount(item.product.price_usd, item.product.discount_percent)
          : item.product.sale_price;
        return sum + unitPrice * item.quantity;
      }, 0);
      const dealPrice = currency === "USD" ? offer.priceUsd : offer.priceLyd;
      return { offer, savingPerSet: currency === "USD" ? roundUsd(regularSet - dealPrice) : regularSet - dealPrice };
    })
    .filter((candidate) => candidate.savingPerSet > 0)
    .sort((a, b) => b.savingPerSet - a.savingPerSet || a.offer.id - b.offer.id);

  let savings = 0;
  const applied: AppliedCombo[] = [];

  for (const candidate of candidates) {
    const repeats = Math.min(
      ...candidate.offer.items.map((item) =>
        Math.floor(getAvailableQuantity(available, item.productId, item.variantId) / item.quantity),
      ),
    );
    if (!Number.isFinite(repeats) || repeats < 1) continue;

    const offerSavings = currency === "USD"
      ? roundUsd(candidate.savingPerSet * repeats)
      : candidate.savingPerSet * repeats;
    savings += offerSavings;
    applied.push({ offerId: candidate.offer.id, name: candidate.offer.name, sets: repeats, savings: offerSavings });

    for (const item of candidate.offer.items) {
      consumeAvailableQuantity(available, item.productId, item.variantId, item.quantity * repeats);
    }
  }

  return { savings: currency === "USD" ? roundUsd(savings) : savings, applied };
}

function getAvailableQuantity(available: Map<string, number>, productId: number, variantId: number | null) {
  if (variantId !== null) return available.get(lineKey(productId, variantId)) ?? 0;
  return [...available.entries()]
    .filter(([key]) => key.startsWith(`${productId}:`))
    .reduce((sum, [, quantity]) => sum + quantity, 0);
}

function consumeAvailableQuantity(
  available: Map<string, number>,
  productId: number,
  variantId: number | null,
  quantity: number,
) {
  if (variantId !== null) {
    const key = lineKey(productId, variantId);
    available.set(key, (available.get(key) ?? 0) - quantity);
    return;
  }

  const productPrefix = `${productId}:`;
  const keys = [...available.keys()]
    .filter((key) => key.startsWith(productPrefix))
    .sort((a, b) => Number(a.slice(productPrefix.length)) - Number(b.slice(productPrefix.length)));
  let remaining = quantity;
  for (const key of keys) {
    if (remaining <= 0) break;
    const consumed = Math.min(remaining, available.get(key) ?? 0);
    available.set(key, (available.get(key) ?? 0) - consumed);
    remaining -= consumed;
  }
}
