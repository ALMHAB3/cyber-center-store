import assert from "node:assert/strict";
import test from "node:test";
import { calculateTieredQuantityTotals } from "../../src/lib/quantity-offers-core.mjs";

const offers = [
  { quantity: 2, priceUsd: 18 },
  { quantity: 3, priceUsd: 25 },
];

function calculate(quantity) {
  return calculateTieredQuantityTotals({
    quantity,
    regularUnitLyd: 65,
    regularUnitUsd: 10,
    offers: offers.map((offer) => ({
      ...offer,
      priceLyd: Math.ceil((offer.priceUsd * 6.2) / 5) * 5,
    })),
  });
}

test("applies the matching two-piece price", () => {
  const result = calculate(2);
  assert.equal(result.totalUsd, 18);
  assert.equal(result.totalLyd, 115);
  assert.equal(result.savingsUsd, 2);
});

test("chooses the best matching three-piece price", () => {
  const result = calculate(3);
  assert.equal(result.totalUsd, 25);
  assert.equal(result.totalLyd, 155);
  assert.equal(result.savingsUsd, 5);
});

test("combines quantity offers to find the best price for four pieces", () => {
  const result = calculate(4);
  assert.equal(result.totalUsd, 35);
  assert.equal(result.bundleCount, 1);
});

test("uses the best combination of tiers for six pieces", () => {
  const result = calculate(6);
  assert.equal(result.totalUsd, 50);
  assert.equal(result.bundleCount, 2);
});

test("charges the regular price below the minimum offer quantity", () => {
  const result = calculate(1);
  assert.equal(result.totalUsd, 10);
  assert.equal(result.totalLyd, 65);
  assert.equal(result.bundleCount, 0);
});
