export type VanexLocation = {
  id: number;
  name: string;
  deliveryFee: number | null;
};

export type VanexCity = {
  id: number;
  name: string;
  deliveryFee: number | null;
  locations: VanexLocation[];
};

export type VanexShipmentInput = {
  orderNumber: string;
  recipientName: string;
  phone: string;
  cityId: number;
  locationId: number | null;
  address: string;
  quantity: number;
  goodsAmountLyd: number;
  goodsAmountUsd: number;
  currency: "LYD" | "USD";
  cashOnDelivery: boolean;
  deliveryPaidBy: "customer" | "market" | "half";
  commissionPaidBy: "customer" | "market";
  extraSizePaidBy: "customer" | "market";
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  notes: string;
};

function positiveId(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function feeValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function parseVanexCities(value: unknown): VanexCity[] {
  if (!Array.isArray(value)) return [];
  const cities: VanexCity[] = [];

  for (const rawCity of value) {
    if (!rawCity || typeof rawCity !== "object") continue;
    const city = rawCity as Record<string, unknown>;
    const id = positiveId(city.id);
    if (!id || typeof city.name !== "string" || !city.name.trim()) continue;

    const locations = Array.isArray(city.locations)
      ? city.locations.flatMap((rawLocation): VanexLocation[] => {
          if (!rawLocation || typeof rawLocation !== "object") return [];
          const location = rawLocation as Record<string, unknown>;
          const locationId = positiveId(location.id);
          if (!locationId || typeof location.name !== "string" || !location.name.trim()) return [];
          return [{
            id: locationId,
            name: location.name.trim(),
            deliveryFee: feeValue(location.price),
          }];
        })
      : [];

    cities.push({
      id,
      name: city.name.trim(),
      deliveryFee: feeValue(city.price),
      locations,
    });
  }

  return cities;
}

export function vanexDescription(orderNumber: string): string {
  return `طلب ${orderNumber} - أصناف إلكترونية`;
}

export function buildVanexPackageBody(input: VanexShipmentInput): Record<string, string | number> {
  const body: Record<string, string | number> = {
    reciever: input.recipientName,
    phone: input.phone,
    city: input.cityId,
    address: input.address,
    store_reference_id: input.orderNumber,
    description: vanexDescription(input.orderNumber),
    qty: input.quantity,
    price: input.cashOnDelivery && input.currency === "LYD" ? input.goodsAmountLyd : 0,
    paid_by: input.cashOnDelivery ? input.deliveryPaidBy : "market",
    commission_by: input.cashOnDelivery ? input.commissionPaidBy : "market",
    extra_size_by: input.cashOnDelivery ? input.extraSizePaidBy : "market",
    leangh: input.lengthCm,
    width: input.widthCm,
    height: input.heightCm,
    payment_methode: "cash",
  };

  if (input.locationId !== null) body.address_child = input.locationId;
  if (input.notes.trim()) body.notes = input.notes.trim();
  if (input.cashOnDelivery && input.currency === "USD") {
    body.currency_type_id = 2;
    body.total_amount = input.goodsAmountUsd;
    body.sticker_notes = "تخليص دولار";
  }
  return body;
}
