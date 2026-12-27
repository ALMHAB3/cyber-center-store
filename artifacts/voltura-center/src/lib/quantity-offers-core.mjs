export function calculateTieredQuantityTotals({ quantity, regularUnitLyd, regularUnitUsd, offers }) {
  function bestTotal(unitPrice, priceForOffer) {
    const totals = Array.from({ length: quantity + 1 }, () => Number.POSITIVE_INFINITY);
    const bundleCounts = Array.from({ length: quantity + 1 }, () => 0);
    totals[0] = 0;

    for (let count = 1; count <= quantity; count += 1) {
      totals[count] = totals[count - 1] + unitPrice;
      bundleCounts[count] = bundleCounts[count - 1];
      for (const offer of offers) {
        if (offer.quantity > count) continue;
        const candidate = totals[count - offer.quantity] + priceForOffer(offer);
        if (candidate < totals[count]) {
          totals[count] = candidate;
          bundleCounts[count] = bundleCounts[count - offer.quantity] + 1;
        }
      }
    }

    return { total: totals[quantity], bundleCount: bundleCounts[quantity] };
  }

  const regularTotalLyd = regularUnitLyd * quantity;
  const regularTotalUsd = regularUnitUsd * quantity;
  const lyd = bestTotal(regularUnitLyd, (offer) => offer.priceLyd);
  const usd = bestTotal(regularUnitUsd, (offer) => offer.priceUsd);

  return {
    totalLyd: lyd.total,
    totalUsd: usd.total,
    savingsLyd: Math.max(0, regularTotalLyd - lyd.total),
    savingsUsd: Math.max(0, regularTotalUsd - usd.total),
    bundleCount: Math.max(usd.bundleCount, lyd.bundleCount),
  };
}
