"use client";

import { useEffect, useState } from "react";
import { getActiveComboOffers, getCartProducts, getCartVariants, type CartVariantData } from "@/app/actions/cart";
import type { ProductCardData } from "@/lib/queries";
import { useCart } from "@/components/store/cart-provider";
import { useMoney } from "@/components/store/currency-provider";
import { calculateComboSavings, type ComboOffer } from "@/lib/combo-offers";
import { usdAfterDiscount } from "@/lib/currency";
import { calculateQuantityOffer } from "@/lib/quantity-offers";

type Fetched = {
  key: string;
  products: Map<number, ProductCardData>;
  variants: Map<number, CartVariantData>;
  offers: ComboOffer[];
};

/** Live product data (price, stock, image) for the lines in the cart. */
export function useCartProducts() {
  const { lines, ready, setQuantity } = useCart();
  const money = useMoney();
  const productIds = [...new Set(lines.map((l) => l.productId))].sort((a, b) => a - b);
  const ids = productIds.join(",");
  const key = ids;
  const [fetched, setFetched] = useState<Fetched | null>(null);

  useEffect(() => {
    if (!ready || !ids) return;
    let cancelled = false;
    Promise.all([
      getCartProducts(ids.split(",").map(Number)),
      getCartVariants(ids.split(",").map(Number)),
      getActiveComboOffers(),
    ]).then(([products, variants, offers]) => {
      if (!cancelled) {
        setFetched({
          key,
          products: new Map(products.map((r) => [r.id, r])),
          variants: new Map(variants.map((r) => [r.id, r])),
          offers,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ids, ready, key]);

  const loading = !ready || (ids !== "" && fetched?.key !== key);
  const map = fetched?.products ?? new Map<number, ProductCardData>();
  const variantMap = fetched?.variants ?? new Map<number, CartVariantData>();

  // Products that no longer exist or were hidden are dropped from the cart.
  useEffect(() => {
    if (loading) return;
    lines.forEach((l) => {
      if (!map.has(l.productId)) setQuantity(l.productId, 0, l.variantId);
    });
    // Only re-check after a fresh fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, fetched]);

  const items = lines
    .map((l) => {
      const product = map.get(l.productId);
      const foundVariant = l.variantId === null ? null : variantMap.get(l.variantId) ?? null;
      const variant = foundVariant?.product_id === l.productId ? foundVariant : null;
      const quantityOffer = product
        ? calculateQuantityOffer({
            quantity: l.quantity,
            salePriceLyd: product.sale_price,
            priceUsd: product.price_usd,
            discountPercent: product.discount_percent,
            offers: product.quantity_offer_tiers,
            rate: money.rate,
          })
        : null;
      return {
        ...l,
        product,
        variant,
        variants: product ? [...variantMap.values()].filter((candidate) => candidate.product_id === product.id) : [],
        quantityOffer,
        variantMissing: l.variantId !== null && !variant,
        chooseColor: Boolean(product?.has_variants && l.variantId === null),
        availableStock: variant?.stock ?? (product?.has_variants
          ? [...variantMap.values()]
              .filter((candidate) => candidate.product_id === product.id)
              .reduce((sum, candidate) => sum + candidate.stock, 0)
          : product?.unassigned_stock ?? 0),
      };
    })
    .filter((i): i is typeof i & { product: ProductCardData } => Boolean(i.product));

  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const saleTotal = items.reduce((s, i) => s + (i.quantityOffer?.totalLyd ?? i.product.sale_price * i.quantity), 0);
  const saleTotalUsd = items.reduce((s, i) => s + (i.quantityOffer?.totalUsd ?? usdAfterDiscount(i.product.price_usd, i.product.discount_percent) * i.quantity), 0);
  const stockIssues = items.filter(
    (i) => i.variantMissing || i.chooseColor || i.quantity > i.availableStock,
  );

  // Same sums in the visitor's display currency (dollar prices come from price_usd, not from the rounded dinar price).
  const subtotalDisplay = items.reduce((s, i) => s + money.listValue(i.product.price, i.product.price_usd) * i.quantity, 0);
  const saleDisplay = items.reduce((s, i) => s + money.saleValue(i.product.sale_price, i.product.price_usd, i.product.discount_percent) * i.quantity, 0);
  const quantityOfferSavingsLyd = items.reduce((sum, item) => sum + (item.quantityOffer?.savingsLyd ?? 0), 0);
  const quantityOfferSavingsUsd = items.reduce((sum, item) => sum + (item.quantityOffer?.savingsUsd ?? 0), 0);
  const quantityOfferSavingsDisplay = money.currency === "USD" ? quantityOfferSavingsUsd : quantityOfferSavingsLyd;
  const cartLines = items.map((item) => ({
    productId: item.product.id,
    variantId: item.variantId,
    quantity: item.quantity,
    salePriceLyd: item.product.sale_price,
    priceUsd: item.product.price_usd,
    discountPercent: item.product.discount_percent,
  }));
  const offers = fetched?.key === key ? fetched.offers : [];
  const comboSavingsLyd = calculateComboSavings(offers, cartLines, "LYD");
  const comboSavingsUsd = calculateComboSavings(offers, cartLines, "USD");
  const subtotalUsd = items.reduce((s, i) => s + Math.ceil(i.product.price_usd) * i.quantity, 0);
  const saleTotalWithCombos = Math.max(0, saleTotal - comboSavingsLyd.savings);
  const saleTotalUsdWithCombos = Math.max(0, saleTotalUsd - comboSavingsUsd.savings);
  const comboSavingsDisplay = money.currency === "USD" ? comboSavingsUsd.savings : comboSavingsLyd.savings;
  const saleDisplayWithCombos = Math.max(0, saleDisplay - quantityOfferSavingsDisplay - comboSavingsDisplay);
  const discountDisplayWithCombos = subtotalDisplay - saleDisplayWithCombos;

  return {
    items,
    loading,
    subtotal,
    saleTotal,
    productDiscount: subtotal - saleTotal,
    stockIssues,
    subtotalDisplay,
    saleDisplay,
    discountDisplay: subtotalDisplay - saleDisplay,
    comboSavingsLyd,
    comboSavingsUsd,
    saleTotalWithCombos,
    subtotalUsd,
    saleTotalUsdWithCombos,
    saleDisplayWithCombos,
    discountDisplayWithCombos,
    comboSavingsDisplay,
    quantityOfferSavingsLyd,
    quantityOfferSavingsUsd,
    quantityOfferSavingsDisplay,
  };
}
