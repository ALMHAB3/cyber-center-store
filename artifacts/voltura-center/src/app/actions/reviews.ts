"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { queryOne, withTransaction } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

const schema = z.object({
  productId: z.number().int().positive(),
  slug: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

export async function submitReview(input: z.infer<typeof schema>): Promise<{ ok: boolean; message: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "اختر تقييماً من 1 إلى 5" };
  const current = await getCurrentUser();
  if (!current) return { ok: false, message: "سجّل دخولك لكتابة تقييم" };

  // Only allow reviews from customers who have a delivered order containing this product
  const purchased = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM public.order_items oi
     JOIN public.orders o ON o.id = oi.order_id
     WHERE oi.product_id = $1 AND o.user_id = $2 AND o.status = 'delivered'
     LIMIT 1`,
    [parsed.data.productId, current.user.id],
  );
  if (!purchased) {
    return { ok: false, message: "التقييم متاح فقط لمن استلم هذا المنتج" };
  }

  const firstName = current.profile.full_name?.trim().split(/\s+/)[0] || "عميل";

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO public.reviews (product_id, user_id, rating, author_name, comment)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (product_id, user_id)
       DO UPDATE SET rating = EXCLUDED.rating, author_name = EXCLUDED.author_name, comment = EXCLUDED.comment`,
      [parsed.data.productId, current.user.id, parsed.data.rating, firstName, parsed.data.comment || null],
    );
    await client.query(
      `UPDATE public.products p
       SET rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM public.reviews WHERE product_id = $1), 0),
           rating_count = (SELECT COUNT(*) FROM public.reviews WHERE product_id = $1)
       WHERE p.id = $1`,
      [parsed.data.productId],
    );
  });

  revalidatePath(`/product/${parsed.data.slug}`);
  return { ok: true, message: "شكراً، تم نشر تقييمك" };
}
