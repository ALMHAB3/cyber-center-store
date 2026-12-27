import test from "node:test";
import assert from "node:assert/strict";
import { usdAfterDiscount } from "../../src/lib/currency.ts";

test("rounds an entered USD product price up for the customer", () => {
  assert.equal(usdAfterDiscount(42.4, 0), 43);
  assert.equal(usdAfterDiscount(42, 0), 42);
});

test("rounds a discounted USD product price up after applying the discount", () => {
  assert.equal(usdAfterDiscount(42.4, 10), 39);
});
