export type CartLine = { productId: number; variantId: number | null; quantity: number };

/** Selects a color for one pending unit, leaving other units available for separate choices. */
export function selectOneCartLineVariant(
  lines: CartLine[],
  productId: number,
  variantId: number,
): CartLine[] {
  const pending = lines.find((line) => line.productId === productId && line.variantId === null);
  if (!pending || pending.quantity < 1) return lines;

  const selected = lines.find((line) => line.productId === productId && line.variantId === variantId);
  if ((selected?.quantity ?? 0) >= 99) return lines;

  const remainingPending = pending.quantity - 1;
  const next = lines.filter((line) =>
    !(line.productId === productId && (line.variantId === null || line.variantId === variantId)),
  );

  if (remainingPending > 0) {
    next.push({ productId, variantId: null, quantity: remainingPending });
  }
  next.push({ productId, variantId, quantity: (selected?.quantity ?? 0) + 1 });
  return next;
}
