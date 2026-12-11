"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function toggleWishlist(productId: number): Promise<{ status: "added" | "removed" | "signin" }> {
  const current = await getCurrentUser();
  if (!current) return { status: "signin" };
  if (!Number.isInteger(productId)) return { status: "removed" };

  const existing = await queryOne<{ product_id: number }>(
    `SELECT product_id FROM public.wishlists WHERE user_id = $1 AND product_id = $2 LIMIT 1`,
    [current.user.id, productId],
  );

  if (existing) {
    await query(`DELETE FROM public.wishlists WHERE user_id = $1 AND product_id = $2`, [current.user.id, productId]);
    revalidatePath("/wishlist");
    return { status: "removed" };
  }
  await query(
    `INSERT INTO public.wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [current.user.id, productId],
  );
  revalidatePath("/wishlist");
  return { status: "added" };
}

export async function getWishlistIds(): Promise<number[]> {
  const current = await getCurrentUser();
  if (!current) return [];
  const rows = await query<{ product_id: number }>(
    `SELECT product_id FROM public.wishlists WHERE user_id = $1`,
    [current.user.id],
  );
  return rows.map((r) => r.product_id);
}
