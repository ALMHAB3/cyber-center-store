"use server";

import { createClient } from "@/lib/supabase/server";
import { getComboOffers, getProductCardsByIds, type ProductCardData } from "@/lib/queries";
import type { ComboOffer } from "@/lib/combo-offers";

export type CartLine = { productId: number; variantId: number | null; quantity: number };
export type CartVariantData = {
  id: number;
  product_id: number;
  color_name: string;
  color_hex: string;
  image_path: string;
  stock: number;
};

const MAX_QTY = 99;

async function getCartId(create: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, cartId: null };
  const { data: existing } = await supabase.from("carts").select("id").eq("user_id", user.id).maybeSingle();
  if (existing || !create) return { supabase, cartId: existing?.id ?? null };
  const { data: created } = await supabase.from("carts").insert({ user_id: user.id }).select("id").single();
  return { supabase, cartId: created?.id ?? null };
}

/** The signed-in customer's saved cart. Empty for guests. */
export async function getServerCart(): Promise<CartLine[]> {
  const { supabase, cartId } = await getCartId(false);
  if (!cartId) return [];
  const { data } = await supabase
    .from("cart_items")
    .select("product_id, variant_id, quantity")
    .eq("cart_id", cartId)
    .order("created_at");
  return (data ?? []).map((r) => ({ productId: r.product_id, variantId: r.variant_id, quantity: r.quantity }));
}

async function saveCartLine(
  supabase: Awaited<ReturnType<typeof createClient>>,
  cartId: string,
  productId: number,
  variantId: number | null,
  quantity: number,
) {
  let query = supabase.from("cart_items").select("id").eq("cart_id", cartId).eq("product_id", productId);
  query = variantId === null ? query.is("variant_id", null) : query.eq("variant_id", variantId);
  const { data: existing } = await query.maybeSingle();
  if (quantity <= 0) {
    if (existing) await supabase.from("cart_items").delete().eq("id", existing.id);
    return;
  }
  const nextQuantity = Math.min(quantity, MAX_QTY);
  if (existing) {
    await supabase.from("cart_items").update({ quantity: nextQuantity }).eq("id", existing.id);
  } else {
    await supabase.from("cart_items").insert({
      cart_id: cartId,
      product_id: productId,
      variant_id: variantId,
      quantity: nextQuantity,
    });
  }
}

export async function setCartQuantity(productId: number, quantity: number, variantId: number | null = null): Promise<{ ok: boolean }> {
  if (
    !Number.isInteger(productId) ||
    !Number.isInteger(quantity) ||
    (variantId !== null && (!Number.isInteger(variantId) || variantId <= 0))
  ) return { ok: false };
  const { supabase, cartId } = await getCartId(true);
  if (!cartId) return { ok: false };
  await saveCartLine(supabase, cartId, productId, variantId, quantity);
  return { ok: true };
}

export async function clearServerCart() {
  const { supabase, cartId } = await getCartId(false);
  if (cartId) await supabase.from("cart_items").delete().eq("cart_id", cartId);
}

/** Merges a guest cart (from localStorage) into the saved cart after sign-in. Quantities add up. */
export async function mergeGuestCart(lines: CartLine[]): Promise<CartLine[]> {
  const { supabase, cartId } = await getCartId(true);
  if (!cartId) return lines;
  const existing = await getServerCart();
  const key = (productId: number, variantId: number | null) => `${productId}:${variantId ?? "none"}`;
  const merged = new Map(existing.map((l) => [key(l.productId, l.variantId ?? null), l]));
  for (const line of lines.slice(0, 50)) {
    if (!Number.isInteger(line.productId) || !Number.isInteger(line.quantity) || line.quantity < 1) continue;
    const variantId = Number.isInteger(line.variantId) && Number(line.variantId) > 0 ? line.variantId : null;
    const lineKey = key(line.productId, variantId);
    const quantity = Math.min(MAX_QTY, (merged.get(lineKey)?.quantity ?? 0) + line.quantity);
    merged.set(lineKey, { productId: line.productId, variantId, quantity });
  }
  for (const line of merged.values()) {
    await saveCartLine(supabase, cartId, line.productId, line.variantId ?? null, line.quantity);
  }
  return getServerCart();
}

/** Current price, stock and image for the items in a cart. */
export async function getCartProducts(ids: number[]): Promise<ProductCardData[]> {
  const clean = ids.filter((id) => Number.isInteger(id)).slice(0, 50);
  return getProductCardsByIds(clean);
}

export async function getCartVariants(ids: number[]): Promise<CartVariantData[]> {
  const clean = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 50);
  if (!clean.length) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("product_variants")
    .select("id, product_id, color_name, color_hex, image_path, stock")
    .in("product_id", clean)
    .eq("is_active", true);
  return (data ?? []) as CartVariantData[];
}

export async function getActiveComboOffers(): Promise<ComboOffer[]> {
  return getComboOffers();
}
