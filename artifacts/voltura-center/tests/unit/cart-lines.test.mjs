import assert from "node:assert/strict";
import test from "node:test";
import { selectOneCartLineVariant } from "../../src/lib/cart-lines.ts";

test("assigns one color and leaves the other combo unit unselected", () => {
  const lines = [
    { productId: 10, variantId: null, quantity: 2 },
    { productId: 11, variantId: null, quantity: 2 },
  ];

  assert.deepEqual(selectOneCartLineVariant(lines, 10, 101), [
    { productId: 11, variantId: null, quantity: 2 },
    { productId: 10, variantId: null, quantity: 1 },
    { productId: 10, variantId: 101, quantity: 1 },
  ]);
});

test("allows each repeated combo unit to choose a different color", () => {
  const afterFirstChoice = [
    { productId: 10, variantId: null, quantity: 1 },
    { productId: 10, variantId: 101, quantity: 1 },
  ];

  assert.deepEqual(selectOneCartLineVariant(afterFirstChoice, 10, 202), [
    { productId: 10, variantId: 101, quantity: 1 },
    { productId: 10, variantId: 202, quantity: 1 },
  ]);
});

test("combines units only when the customer chooses the same color", () => {
  const afterFirstChoice = [
    { productId: 10, variantId: null, quantity: 1 },
    { productId: 10, variantId: 101, quantity: 1 },
  ];

  assert.deepEqual(selectOneCartLineVariant(afterFirstChoice, 10, 101), [
    { productId: 10, variantId: 101, quantity: 2 },
  ]);
});
