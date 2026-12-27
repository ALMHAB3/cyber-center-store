import assert from "node:assert/strict";
import test from "node:test";
import { summarizeSupplierPayments } from "../../src/lib/shipment-payment-summary.ts";

const receipt = {
  goods_cost_lyd: 16600,
  shipping_cost_lyd: 954,
  customs_cost_lyd: 0,
  total_cost_lyd: 17554,
  paid_before_system_lyd: 16600,
};

test("keeps old supplier payments and legacy balances visibly unclassified", () => {
  const summary = summarizeSupplierPayments(receipt, [
    { amount_lyd: 934, payment_type: "unclassified" },
  ]);

  assert.deepEqual(summary, {
    goodsPaid: 0,
    shippingPaid: 0,
    unclassifiedPaid: 17534,
    goodsDue: 16600,
    shippingDue: 954,
    totalDue: 20,
  });
});

test("classifies verified legacy goods payment without assigning the later row", () => {
  const summary = summarizeSupplierPayments(
    { ...receipt, paid_before_system_type: "goods" },
    [{ amount_lyd: 934, payment_type: "unclassified" }],
  );

  assert.deepEqual(summary, {
    goodsPaid: 16600,
    shippingPaid: 0,
    unclassifiedPaid: 934,
    goodsDue: 0,
    shippingDue: 954,
    totalDue: 20,
  });
});

test("caps component payments at their own remaining component", () => {
  const summary = summarizeSupplierPayments(
    { ...receipt, paid_before_system_type: "goods" },
    [
      { amount_lyd: 934, payment_type: "unclassified" },
      { amount_lyd: 954, payment_type: "shipping" },
    ],
  );

  assert.deepEqual(summary, {
    goodsPaid: 16600,
    shippingPaid: 954,
    unclassifiedPaid: 934,
    goodsDue: 0,
    shippingDue: 0,
    totalDue: 0,
  });
});
