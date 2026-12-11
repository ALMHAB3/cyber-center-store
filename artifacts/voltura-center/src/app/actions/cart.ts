"use server";

import { query, queryOne } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProductCardsByIds, type ProductCardData } from "@/lib/queries";

export type CartLine = { productId: number; quantity: number };

const MAX_QTY = 99;

async function getCartId(create: boolean): Promise<string | null> {
  const current = await getCurrentUser();
  if (!current) return null;
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM public.carts WHERE user_id = $1 LIMIT 1`,
    [current.user.id],
  );
  if (existing || !create) return existing?.id ?? null;
  const created = await queryOne<{ id: string }>(
    `INSERT INTO public.carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING id`,
    [current.user.id],
  );
  return created?.id ?? null;
}

/** The signed-in customer's saved cart. Empty for guests. */
export async function getServerCart(): Promise<CartLine[]> {
  const cartId = await getCartId(false);
  if (!cartId) return [];
  const rows = await query<{ product_id: number; quantity: number }>(
    `SELECT product_id, quantity FROM public.cart_items WHERE cart_id = $1 ORDER BY created_at ASC`,
    [cartId],
  );
  return rows.map((r) => ({ productId: r.product_id, quantity: r.quantity }));
}

export async function setCartQuantity(productId: number, quantity: number): Promise<{ ok: boolean }> {
  if (!Number.isInteger(productId) || !Number.isInteger(quantity)) return { ok: false };
  const cartId = await getCartId(true);
  if (!cartId) return { ok: false };
  if (quantity <= 0) {
    await query(`DELETE FROM public.cart_items WHERE cart_id = $1 AND product_id = $2`, [cartId, productId]);
  } else {
    await query(
      `INSERT INTO public.cart_items (cart_id, product_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [cartId, productId, Math.min(quantity, MAX_QTY)],
    );
  }
  return { ok: true };
}

export async function clearServerCart() {
  const cartId = await getCartId(false);
  if (cartId) await query(`DELETE FROM public.cart_items WHERE cart_id = $1`, [cartId]);
}

/** Merges a guest cart (from localStorage) into the saved cart after sign-in. Quantities add up. */
export async function mergeGuestCart(lines: CartLine[]): Promise<CartLine[]> {
  const cartId = await getCartId(true);
  if (!cartId) return lines;
  const existing = await getServerCart();
  const merged = new Map(existing.map((l) => [l.productId, l.quantity]));
  for (const line of lines.slice(0, 50)) {
    if (!Number.isInteger(line.productId) || !Number.isInteger(line.quantity) || line.quantity < 1) continue;
    merged.set(line.productId, Math.min(MAX_QTY, (merged.get(line.productId) ?? 0) + line.quantity));
  }
  for (const [productId, quantity] of merged.entries()) {
    await query(
      `INSERT INTO public.cart_items (cart_id, product_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [cartId, productId, quantity],
    );
  }
  return getServerCart();
}

/** Current price, stock and image for the items in a cart. */
export async function getCartProducts(ids: number[]): Promise<ProductCardData[]> {
  const clean = ids.filter((id) => Number.isInteger(id)).slice(0, 50);
  return getProductCardsByIds(clean);
}
