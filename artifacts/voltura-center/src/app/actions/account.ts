"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { addressSchema, profileSchema } from "@/lib/validation";

type Result = { ok: boolean; message: string };

export async function updateProfile(input: unknown): Promise<Result> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const current = await getCurrentUser();
  if (!current) return { ok: false, message: "سجّل دخولك أولاً" };

  try {
    await query(
      `UPDATE public.profiles SET full_name = $1, phone = $2, updated_at = now() WHERE id = $3`,
      [parsed.data.fullName, parsed.data.phone, current.user.id],
    );
  } catch {
    return { ok: false, message: "تعذّر حفظ البيانات" };
  }
  revalidatePath("/account", "layout");
  return { ok: true, message: "تم حفظ بياناتك" };
}

export async function saveAddress(input: unknown): Promise<Result> {
  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const current = await getCurrentUser();
  if (!current) return { ok: false, message: "سجّل دخولك أولاً" };

  const d = parsed.data;
  try {
    if (d.isDefault) {
      await query(`UPDATE public.addresses SET is_default = false WHERE user_id = $1`, [current.user.id]);
    }
    const countRow = await queryOne<{ cnt: number }>(
      `SELECT COUNT(*)::bigint AS cnt FROM public.addresses WHERE user_id = $1`,
      [current.user.id],
    );
    const isDefault = d.isDefault || !(countRow?.cnt ?? 0);
    await query(
      `INSERT INTO public.addresses (user_id, label, recipient_name, phone, city_id, details, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [current.user.id, d.label, d.recipientName, d.phone, d.cityId, d.details, isDefault],
    );
  } catch {
    return { ok: false, message: "تعذّر حفظ العنوان" };
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "تم حفظ العنوان" };
}

export async function deleteAddress(id: number) {
  const current = await getCurrentUser();
  if (!current) return;
  await query(`DELETE FROM public.addresses WHERE id = $1 AND user_id = $2`, [id, current.user.id]);
  revalidatePath("/account/addresses");
}

export async function setDefaultAddress(id: number) {
  const current = await getCurrentUser();
  if (!current) return;
  await query(`UPDATE public.addresses SET is_default = false WHERE user_id = $1`, [current.user.id]);
  await query(`UPDATE public.addresses SET is_default = true WHERE id = $1 AND user_id = $2`, [id, current.user.id]);
  revalidatePath("/account/addresses");
}
