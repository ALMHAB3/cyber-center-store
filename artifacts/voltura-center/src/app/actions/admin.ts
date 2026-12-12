"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { query, queryOne, withTransaction, type OrderStatus } from "@/lib/db";
import { discountedPrice, normalizeSearch } from "@/lib/format";
import {
  bannerSchema,
  brandSchema,
  categorySchema,
  citySchema,
  couponSchema,
  productSchema,
  type ProductFormValues,
} from "@/lib/admin-schemas";
import { createVanexShipment, vanexConfigured } from "@/lib/vanex";

export type ActionResult = { ok: boolean; message: string; id?: number };

const bool = (fd: FormData, key: string) => fd.get(key) === "on" || fd.get(key) === "true";
const str = (fd: FormData, key: string) => (fd.get(key) as string | null) ?? undefined;

function dbError(err: unknown): ActionResult {
  const e = err as { code?: string; message?: string };
  if (e?.code === "23505") return { ok: false, message: "القيمة مستخدمة مسبقاً (الرابط أو الكود أو SKU مكرر)" };
  if (e?.code === "23503") return { ok: false, message: "لا يمكن الحذف: هذا العنصر مرتبط بطلبات أو منتجات" };
  return { ok: false, message: e?.message ?? "حدث خطأ غير متوقع" };
}

function refreshStore() {
  revalidatePath("/", "layout");
}

// ───────────── Products ─────────────
export async function saveProduct(id: number | null, values: ProductFormValues): Promise<ActionResult> {
  await requireAdmin();
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;

  const salePrice = discountedPrice(d.price, d.discountPercent);
  const searchText = normalizeSearch(`${d.name} ${d.sku ?? ""}`);
  const specs = Object.fromEntries(d.specs.filter((s) => s.key && s.value).map((s) => [s.key, s.value]));
  const offerEndsAt = d.offerEndsAt ? new Date(d.offerEndsAt).toISOString() : null;

  try {
    const productId = await withTransaction(async (client) => {
      let pid = id;
      if (id) {
        await client.query(
          `UPDATE public.products
           SET name = $1, slug = $2, sku = $3, category_id = $4, brand_id = $5,
               description = $6, price = $7, discount_percent = $8, sale_price = $9,
               cost_price = $10, stock = $11, warranty_months = $12, offer_ends_at = $13,
               is_featured = $14, is_active = $15, specs = $16::jsonb, search_text = $17,
               updated_at = now()
           WHERE id = $18`,
          [
            d.name,
            d.slug,
            d.sku || null,
            d.categoryId,
            d.brandId,
            d.description || null,
            d.price,
            d.discountPercent,
            salePrice,
            d.costPrice,
            d.stock,
            d.warrantyMonths,
            offerEndsAt,
            d.isFeatured,
            d.isActive,
            JSON.stringify(specs),
            searchText,
            id,
          ],
        );
      } else {
        const res = await client.query<{ id: number }>(
          `INSERT INTO public.products (
             name, slug, sku, category_id, brand_id, description, price, discount_percent,
             sale_price, cost_price, stock, warranty_months, offer_ends_at, is_featured,
             is_active, specs, search_text
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17)
           RETURNING id`,
          [
            d.name,
            d.slug,
            d.sku || null,
            d.categoryId,
            d.brandId,
            d.description || null,
            d.price,
            d.discountPercent,
            salePrice,
            d.costPrice,
            d.stock,
            d.warrantyMonths,
            offerEndsAt,
            d.isFeatured,
            d.isActive,
            JSON.stringify(specs),
            searchText,
          ],
        );
        pid = res.rows[0].id;
      }

      await client.query(`DELETE FROM public.product_images WHERE product_id = $1`, [pid!]);
      for (let i = 0; i < d.images.length; i++) {
        await client.query(
          `INSERT INTO public.product_images (product_id, path, alt, sort_order) VALUES ($1, $2, $3, $4)`,
          [pid!, d.images[i].path, d.name, i],
        );
      }
      return pid!;
    });

    refreshStore();
    return { ok: true, message: "تم حفظ المنتج", id: productId };
  } catch (err) {
    return dbError(err);
  }
}

export async function deleteProduct(id: number): Promise<ActionResult> {
  await requireAdmin();
  try {
    await query(`DELETE FROM public.products WHERE id = $1`, [id]);
    refreshStore();
    return { ok: true, message: "تم حذف المنتج" };
  } catch (err) {
    return dbError(err);
  }
}

// ───────────── Categories / brands / banners / coupons / cities (FormData forms) ─────────────
export async function saveCategory(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = categorySchema.safeParse({
    name: str(fd, "name"),
    slug: str(fd, "slug"),
    icon: str(fd, "icon"),
    parentId: str(fd, "parentId"),
    sortOrder: str(fd, "sortOrder") || 0,
    description: str(fd, "description"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  try {
    if (id) {
      await query(
        `UPDATE public.categories SET name=$1, slug=$2, icon=$3, parent_id=$4, sort_order=$5, description=$6, is_active=$7 WHERE id=$8`,
        [d.name, d.slug, d.icon, d.parentId, d.sortOrder, d.description || null, d.isActive, id],
      );
    } else {
      await query(
        `INSERT INTO public.categories (name, slug, icon, parent_id, sort_order, description, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [d.name, d.slug, d.icon, d.parentId, d.sortOrder, d.description || null, d.isActive],
      );
    }
    refreshStore();
    return { ok: true, message: "تم حفظ القسم" };
  } catch (err) {
    return dbError(err);
  }
}

export async function saveBrand(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = brandSchema.safeParse({
    name: str(fd, "name"),
    slug: str(fd, "slug"),
    sortOrder: str(fd, "sortOrder") || 0,
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  try {
    if (id) {
      await query(
        `UPDATE public.brands SET name=$1, slug=$2, sort_order=$3, is_active=$4 WHERE id=$5`,
        [d.name, d.slug, d.sortOrder, d.isActive, id],
      );
    } else {
      await query(
        `INSERT INTO public.brands (name, slug, sort_order, is_active) VALUES ($1,$2,$3,$4)`,
        [d.name, d.slug, d.sortOrder, d.isActive],
      );
    }
    refreshStore();
    return { ok: true, message: "تم حفظ الماركة" };
  } catch (err) {
    return dbError(err);
  }
}

export async function saveBanner(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = bannerSchema.safeParse({
    title: str(fd, "title"),
    subtitle: str(fd, "subtitle"),
    imagePath: str(fd, "imagePath"),
    linkUrl: str(fd, "linkUrl"),
    buttonLabel: str(fd, "buttonLabel"),
    sortOrder: str(fd, "sortOrder") || 0,
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  try {
    if (id) {
      await query(
        `UPDATE public.banners SET title=$1, subtitle=$2, image_path=$3, link_url=$4, button_label=$5, sort_order=$6, is_active=$7 WHERE id=$8`,
        [d.title, d.subtitle || null, d.imagePath, d.linkUrl || null, d.buttonLabel || null, d.sortOrder, d.isActive, id],
      );
    } else {
      await query(
        `INSERT INTO public.banners (title, subtitle, image_path, link_url, button_label, sort_order, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [d.title, d.subtitle || null, d.imagePath, d.linkUrl || null, d.buttonLabel || null, d.sortOrder, d.isActive],
      );
    }
    refreshStore();
    return { ok: true, message: "تم حفظ البانر" };
  } catch (err) {
    return dbError(err);
  }
}

export async function saveCoupon(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = couponSchema.safeParse({
    code: str(fd, "code"),
    type: str(fd, "type"),
    value: str(fd, "value"),
    minSubtotal: str(fd, "minSubtotal") || 0,
    maxDiscount: str(fd, "maxDiscount"),
    usageLimit: str(fd, "usageLimit"),
    expiresAt: str(fd, "expiresAt"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.type === "percent" && d.value > 90) return { ok: false, message: "أقصى نسبة خصم 90%" };
  const id = Number(fd.get("id")) || null;
  const expiresAt = d.expiresAt
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d.expiresAt) ? `${d.expiresAt}T23:59:59+02:00` : d.expiresAt).toISOString()
    : null;
  try {
    if (id) {
      await query(
        `UPDATE public.coupons SET code=$1, type=$2, value=$3, min_subtotal=$4, max_discount=$5, usage_limit=$6, expires_at=$7, is_active=$8 WHERE id=$9`,
        [d.code, d.type, d.value, d.minSubtotal, d.maxDiscount, d.usageLimit, expiresAt, d.isActive, id],
      );
    } else {
      await query(
        `INSERT INTO public.coupons (code, type, value, min_subtotal, max_discount, usage_limit, expires_at, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [d.code, d.type, d.value, d.minSubtotal, d.maxDiscount, d.usageLimit, expiresAt, d.isActive],
      );
    }
    revalidatePath("/admin/coupons");
    return { ok: true, message: "تم حفظ الكوبون" };
  } catch (err) {
    return dbError(err);
  }
}

export async function saveCity(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = citySchema.safeParse({
    name: str(fd, "name"),
    deliveryFee: str(fd, "deliveryFee"),
    deliveryDays: str(fd, "deliveryDays"),
    vanexCityId: str(fd, "vanexCityId"),
    isActive: bool(fd, "isActive"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const id = Number(fd.get("id")) || null;
  try {
    if (id) {
      await query(
        `UPDATE public.cities SET name=$1, delivery_fee=$2, delivery_days=$3, vanex_city_id=$4, is_active=$5 WHERE id=$6`,
        [d.name, d.deliveryFee, d.deliveryDays || null, d.vanexCityId, d.isActive, id],
      );
    } else {
      await query(
        `INSERT INTO public.cities (name, delivery_fee, delivery_days, vanex_city_id, is_active) VALUES ($1,$2,$3,$4,$5)`,
        [d.name, d.deliveryFee, d.deliveryDays || null, d.vanexCityId, d.isActive],
      );
    }
    revalidatePath("/admin/cities");
    revalidatePath("/shipping");
    return { ok: true, message: "تم حفظ المدينة" };
  } catch (err) {
    return dbError(err);
  }
}

const DELETABLE_TABLES: Record<string, string> = {
  categories: "public.categories",
  brands: "public.brands",
  banners: "public.banners",
  coupons: "public.coupons",
  cities: "public.cities",
};

export async function deleteRow(
  table: "categories" | "brands" | "banners" | "coupons" | "cities",
  id: number,
): Promise<ActionResult> {
  await requireAdmin();
  const target = DELETABLE_TABLES[table];
  if (!target) return { ok: false, message: "غير مسموح" };
  try {
    await query(`DELETE FROM ${target} WHERE id = $1`, [id]);
    refreshStore();
    return { ok: true, message: "تم الحذف" };
  } catch (err) {
    return dbError(err);
  }
}

// ───────────── Orders ─────────────
const statuses: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];

export async function updateOrder(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "") as OrderStatus;
  if (!statuses.includes(status)) return { ok: false, message: "حالة غير صحيحة" };
  const tracking = String(fd.get("vanexTracking") ?? "").trim() || null;

  try {
    await withTransaction(async (client) => {
      const existingRes = await client.query<{ status: OrderStatus; coupon_id: number | null }>(
        `SELECT status, coupon_id FROM public.orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const prev = existingRes.rows[0];
      if (!prev) throw new Error("الطلب غير موجود");

      await client.query(
        `UPDATE public.orders SET status = $1, vanex_tracking = $2, updated_at = now() WHERE id = $3`,
        [status, tracking, id],
      );

      // Return stock on cancellation, or deduct again if un-cancelled
      if (status === "cancelled" && prev.status !== "cancelled") {
        await client.query(
          `UPDATE public.products p
           SET stock = p.stock + oi.quantity,
               sold_count = GREATEST(0, p.sold_count - oi.quantity),
               updated_at = now()
           FROM public.order_items oi
           WHERE oi.order_id = $1 AND oi.product_id = p.id`,
          [id],
        );
        if (prev.coupon_id) {
          await client.query(
            `UPDATE public.coupons SET used_count = GREATEST(0, used_count - 1) WHERE id = $1`,
            [prev.coupon_id],
          );
        }
      } else if (prev.status === "cancelled" && status !== "cancelled") {
        await client.query(
          `UPDATE public.products p
           SET stock = p.stock - oi.quantity,
               sold_count = p.sold_count + oi.quantity,
               updated_at = now()
           FROM public.order_items oi
           WHERE oi.order_id = $1 AND oi.product_id = p.id`,
          [id],
        );
      }
    });

    revalidatePath("/admin", "layout");
    return { ok: true, message: "تم تحديث الطلب" };
  } catch (err) {
    return dbError(err);
  }
}

export async function sendToVanex(orderId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!vanexConfigured()) return { ok: false, message: "أضف VANEX_API_URL و VANEX_API_KEY في الإعدادات أولاً" };

  const order = await queryOne<{
    id: string;
    order_number: string;
    customer_name: string;
    phone: string;
    city_name: string;
    address: string;
    total: number;
    payment_method: string;
    notes: string | null;
    vanex_city_id: number | null;
  }>(
    `SELECT o.id, o.order_number, o.customer_name, o.phone, o.city_name, o.address, o.total, o.payment_method, o.notes, c.vanex_city_id
     FROM public.orders o
     LEFT JOIN public.cities c ON c.id = o.city_id
     WHERE o.id = $1`,
    [orderId],
  );
  if (!order) return { ok: false, message: "الطلب غير موجود" };

  const orderItems = await query<{ product_name: string; quantity: number }>(
    `SELECT product_name, quantity FROM public.order_items WHERE order_id = $1`,
    [orderId],
  );

  const result = await createVanexShipment({
    ...order,
    order_items: orderItems,
    city: order.vanex_city_id ? { vanex_city_id: order.vanex_city_id } : null,
  });
  if (!result.ok) return { ok: false, message: result.message };
  await query(`UPDATE public.orders SET vanex_tracking = $1, status = 'shipped', updated_at = now() WHERE id = $2`, [
    result.tracking,
    orderId,
  ]);
  revalidatePath("/admin", "layout");
  return { ok: true, message: `تم إنشاء الشحنة: ${result.tracking}` };
}
