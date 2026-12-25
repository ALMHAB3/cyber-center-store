import assert from "node:assert/strict";
import test from "node:test";
import { buildVanexPackageBody, parseVanexCities, vanexDescription } from "../../src/lib/vanex-shipping-core.ts";

const baseInput = {
  orderNumber: "VC-100",
  recipientName: "عميل",
  phone: "0912345678",
  cityId: 2,
  locationId: 22,
  address: "شارع الاختبار",
  quantity: 2,
  goodsAmountLyd: 120,
  goodsAmountUsd: 20.25,
  currency: "LYD",
  cashOnDelivery: true,
  deliveryPaidBy: "customer",
  commissionPaidBy: "customer",
  extraSizePaidBy: "market",
  lengthCm: 30,
  widthCm: 20,
  heightCm: 10,
  notes: "اتصل قبل الوصول",
};

test("parses live Vanex cities and keeps region-specific locations and fees", () => {
  assert.deepEqual(parseVanexCities([
    {
      id: "2",
      name: "طرابلس",
      price: "15.00",
      locations: [{ id: 22, name: "السياحية", price: 18 }],
    },
    { id: "bad", name: "غير صالح" },
  ]), [
    {
      id: 2,
      name: "طرابلس",
      deliveryFee: 15,
      locations: [{ id: 22, name: "السياحية", deliveryFee: 18 }],
    },
  ]);
});

test("builds a LYD cash-on-delivery shipment with the chosen city and fee responsibility", () => {
  const body = buildVanexPackageBody(baseInput);
  assert.equal(body.price, 120);
  assert.equal(body.city, 2);
  assert.equal(body.address_child, 22);
  assert.equal(body.paid_by, "customer");
  assert.equal(body.commission_by, "customer");
  assert.equal(body.extra_size_by, "market");
  assert.equal(body.store_reference_id, "VC-100");
  assert.equal(body.description, vanexDescription("VC-100"));
  assert.equal("currency_type_id" in body, false);
});

test("sends USD cash collection using Vanex foreign-currency fields and sticker note", () => {
  const body = buildVanexPackageBody({ ...baseInput, currency: "USD" });
  assert.equal(body.price, 0);
  assert.equal(body.currency_type_id, 2);
  assert.equal(body.total_amount, 20.25);
  assert.equal(body.sticker_notes, "تخليص دولار");
});

test("does not collect product price or add foreign currency for prepaid orders", () => {
  const body = buildVanexPackageBody({ ...baseInput, currency: "USD", cashOnDelivery: false });
  assert.equal(body.price, 0);
  assert.equal(body.paid_by, "market");
  assert.equal(body.commission_by, "market");
  assert.equal(body.extra_size_by, "market");
  assert.equal("currency_type_id" in body, false);
  assert.equal("total_amount" in body, false);
});
