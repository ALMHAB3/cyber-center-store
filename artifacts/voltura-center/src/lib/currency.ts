/** Store display currency. Checkout separately records the customer's payment currency. */
export type Currency = "LYD" | "USD";
export const CURRENCY_COOKIE = "vc-currency";

export function isCurrency(value: unknown): value is Currency {
  return value === "LYD" || value === "USD";
}

const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdCostPrecision = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 8 });

/** "$490" for whole dollars, "$431.20" when there are cents. */
export function formatUsd(value: number | null | undefined): string {
  const v = Math.round((value ?? 0) * 100) / 100;
  return Number.isInteger(v) ? usdWhole.format(v) : usdCents.format(v);
}

/** Inventory unit costs may carry sub-cent precision after freight allocation. */
export function formatUsdCost(value: number | null | undefined): string {
  return usdCostPrecision.format(value ?? 0);
}

/** Discounted USD sale prices round up to whole dollars; undiscounted prices retain their cents. */
export function usdAfterDiscount(priceUsd: number, percent: number): number {
  if (percent <= 0) return priceUsd;
  const priceCents = Math.round(priceUsd * 100);
  return Math.ceil((priceCents * (100 - percent)) / 10_000);
}

/** A dinar amount (delivery fee, coupon, total) shown in dollars at the current rate. */
export function lydToUsd(lyd: number, rate: number): number {
  return rate > 0 ? Math.round((lyd / rate) * 100) / 100 : 0;
}

/** Mirrors public.ceil5(): dinar price from dollars, rounded up to the next 5. Admin previews only. */
export function lydFromUsd(usd: number, rate: number): number {
  return Math.ceil((usd * rate) / 5) * 5;
}
