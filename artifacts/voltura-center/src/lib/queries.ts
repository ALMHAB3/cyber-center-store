import "server-only";
import { cache } from "react";
import { query, queryOne, type Banner, type Brand, type Category } from "./db";
import { normalizeSearch } from "./format";
import { site } from "./site";

export type { Category, Brand };

type CardRow = {
  id: number;
  name: string;
  slug: string;
  price: number;
  sale_price: number;
  discount_percent: number;
  stock: number;
  rating_avg: number;
  rating_count: number;
  sold_count: number;
  is_featured: boolean;
  offer_ends_at: string | null;
  created_at: string;
  brand_name: string | null;
  brand_slug: string | null;
  first_image: string | null;
};

export type ProductCardData = {
  id: number;
  name: string;
  slug: string;
  price: number;
  sale_price: number;
  discount_percent: number;
  stock: number;
  rating_avg: number;
  rating_count: number;
  sold_count: number;
  is_featured: boolean;
  offer_ends_at: string | null;
  created_at: string;
  brand: { name: string; slug: string } | null;
  image: string | null;
};

const CARD_SQL = `
  SELECT
    p.id, p.name, p.slug, p.price, p.sale_price, p.discount_percent,
    p.stock, p.rating_avg, p.rating_count, p.sold_count,
    p.is_featured, p.offer_ends_at, p.created_at,
    b.name AS brand_name, b.slug AS brand_slug,
    (
      SELECT pi.path
      FROM public.product_images pi
      WHERE pi.product_id = p.id
      ORDER BY pi.sort_order ASC, pi.id ASC
      LIMIT 1
    ) AS first_image
  FROM public.products p
  LEFT JOIN public.brands b ON b.id = p.brand_id
`;

function toCard(row: CardRow): ProductCardData {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    price: row.price,
    sale_price: row.sale_price,
    discount_percent: row.discount_percent,
    stock: row.stock,
    rating_avg: Number(row.rating_avg),
    rating_count: row.rating_count,
    sold_count: row.sold_count,
    is_featured: row.is_featured,
    offer_ends_at: row.offer_ends_at ? new Date(row.offer_ends_at).toISOString() : null,
    created_at: new Date(row.created_at).toISOString(),
    brand: row.brand_name && row.brand_slug ? { name: row.brand_name, slug: row.brand_slug } : null,
    image: row.first_image ?? null,
  };
}

export const getCategories = cache(async (): Promise<Category[]> => {
  if (site.storefrontPaused) return [];
  return query<Category>(
    `SELECT * FROM public.categories WHERE is_active = true ORDER BY sort_order ASC, id ASC`,
  );
});

export async function getCategoryTree() {
  const all = await getCategories();
  const roots = all.filter((c) => c.parent_id === null);
  return roots.map((root) => ({ ...root, children: all.filter((c) => c.parent_id === root.id) }));
}

export const getBrands = cache(async (): Promise<Brand[]> => {
  if (site.storefrontPaused) return [];
  return query<Brand>(
    `SELECT * FROM public.brands WHERE is_active = true ORDER BY sort_order ASC, id ASC`,
  );
});

export async function getBanners(): Promise<Banner[]> {
  if (site.storefrontPaused) return [];
  return query<Banner>(
    `SELECT * FROM public.banners WHERE is_active = true ORDER BY sort_order ASC, id ASC`,
  );
}

export async function getCities() {
  if (site.storefrontPaused) return [];
  return query<{ id: number; name: string; delivery_fee: number; delivery_days: string | null }>(
    `SELECT id, name, delivery_fee, delivery_days FROM public.cities WHERE is_active = true ORDER BY sort_order ASC, id ASC`,
  );
}

export async function getProductCards(
  kind: "featured" | "latest" | "offers" | "bestsellers",
  limit = 8,
): Promise<ProductCardData[]> {
  if (site.storefrontPaused) return [];
  let where = `WHERE p.is_active = true`;
  let order = `ORDER BY p.created_at DESC`;
  if (kind === "featured") {
    where += ` AND p.is_featured = true`;
    order = `ORDER BY p.created_at DESC`;
  } else if (kind === "offers") {
    where += ` AND p.discount_percent > 0 AND p.stock > 0`;
    order = `ORDER BY p.discount_percent DESC, p.created_at DESC`;
  } else if (kind === "bestsellers") {
    order = `ORDER BY p.sold_count DESC, p.created_at DESC`;
  }
  const rows = await query<CardRow>(`${CARD_SQL} ${where} ${order} LIMIT $1`, [limit]);
  return rows.map(toCard);
}

/** Keep the public catalog visible while the order flow remains paused. */
export async function getCatalogPreview(limit = 24): Promise<ProductCardData[]> {
  const rows = await query<CardRow>(
    `${CARD_SQL} WHERE p.is_active = true ORDER BY p.is_featured DESC, p.created_at DESC, p.id DESC LIMIT $1`,
    [limit],
  );
  return rows.map(toCard);
}

/** The earliest offer end date among discounted products, for the home page countdown. */
export async function getNextOfferEnd(): Promise<string | null> {
  if (site.storefrontPaused) return null;
  const row = await queryOne<{ offer_ends_at: string }>(
    `SELECT offer_ends_at
     FROM public.products
     WHERE is_active = true AND discount_percent > 0 AND offer_ends_at > now()
     ORDER BY offer_ends_at ASC
     LIMIT 1`,
  );
  return row?.offer_ends_at ? new Date(row.offer_ends_at).toISOString() : null;
}

// ───────────────────────── Listing with filters ─────────────────────────

export const SORTS = {
  newest: "الأحدث",
  popular: "الأكثر مبيعاً",
  price_asc: "السعر: من الأقل",
  price_desc: "السعر: من الأعلى",
  rating: "الأعلى تقييماً",
} as const;
export type SortKey = keyof typeof SORTS;

export type ListingParams = {
  q?: string;
  categorySlug?: string;
  brands: string[];
  min?: number;
  max?: number;
  inStock: boolean;
  offers: boolean;
  spec: Record<string, string>;
  sort: SortKey;
  page: number;
};

export const PAGE_SIZE = 12;

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseListingParams(sp: SearchParams, categorySlug?: string): ListingParams {
  const num = (v?: string) => {
    const n = Number(v);
    return v && Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
  };
  const sort = first(sp.sort) as SortKey;
  const specValues = sp.spec ? (Array.isArray(sp.spec) ? sp.spec : [sp.spec]) : [];
  const spec: Record<string, string> = {};
  for (const entry of specValues) {
    const i = entry.indexOf(":");
    if (i > 0) spec[entry.slice(0, i)] = entry.slice(i + 1);
  }
  return {
    q: first(sp.q)?.slice(0, 80) || undefined,
    categorySlug,
    brands: (first(sp.brand) ?? "").split(",").filter(Boolean),
    min: num(first(sp.min)),
    max: num(first(sp.max)),
    inStock: first(sp.stock) === "1",
    offers: first(sp.offers) === "1",
    spec,
    sort: sort && sort in SORTS ? sort : "newest",
    page: Math.max(1, num(first(sp.page)) ?? 1),
  };
}

export async function getListing(params: ListingParams) {
  if (site.storefrontPaused) {
    return { category: null, products: [], total: 0, pages: 0 };
  }
  const [categories, brands] = await Promise.all([getCategories(), getBrands()]);

  const conditions: string[] = [`p.is_active = true`];
  const values: unknown[] = [];
  const push = (val: unknown) => {
    values.push(val);
    return `$${values.length}`;
  };

  const category = params.categorySlug ? categories.find((c) => c.slug === params.categorySlug) : undefined;
  if (category) {
    const categoryIds = [category.id, ...categories.filter((c) => c.parent_id === category.id).map((c) => c.id)];
    conditions.push(`p.category_id = ANY(${push(categoryIds)}::bigint[])`);
  }
  if (params.q) {
    const term = normalizeSearch(params.q).replace(/[%_,()*\\]/g, " ").trim();
    if (term) {
      conditions.push(`p.search_text ILIKE ${push(`%${term}%`)}`);
    }
  }
  if (params.brands.length) {
    const ids = brands.filter((b) => params.brands.includes(b.slug)).map((b) => b.id);
    conditions.push(`p.brand_id = ANY(${push(ids.length ? ids : [-1])}::bigint[])`);
  }
  if (params.min !== undefined) {
    conditions.push(`p.sale_price >= ${push(params.min)}`);
  }
  if (params.max !== undefined) {
    conditions.push(`p.sale_price <= ${push(params.max)}`);
  }
  if (params.inStock) {
    conditions.push(`p.stock > 0`);
  }
  if (params.offers) {
    conditions.push(`p.discount_percent > 0`);
  }
  for (const [key, value] of Object.entries(params.spec)) {
    conditions.push(`p.specs @> ${push(JSON.stringify({ [key]: value }))}::jsonb`);
  }

  let orderBy = `p.created_at DESC`;
  switch (params.sort) {
    case "price_asc":
      orderBy = `p.sale_price ASC`;
      break;
    case "price_desc":
      orderBy = `p.sale_price DESC`;
      break;
    case "popular":
      orderBy = `p.sold_count DESC`;
      break;
    case "rating":
      orderBy = `p.rating_avg DESC, p.rating_count DESC`;
      break;
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;
  const countRow = await queryOne<{ total: number }>(
    `SELECT COUNT(*)::bigint AS total FROM public.products p ${whereClause}`,
    values,
  );
  const total = countRow?.total ?? 0;

  const offset = (params.page - 1) * PAGE_SIZE;
  const limitParam = push(PAGE_SIZE);
  const offsetParam = push(offset);

  const rows = await query<CardRow>(
    `${CARD_SQL} ${whereClause} ORDER BY ${orderBy}, p.id DESC LIMIT ${limitParam} OFFSET ${offsetParam}`,
    values,
  );

  return {
    category: category ?? null,
    products: rows.map(toCard),
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

/** Filter options for a listing: brands present and spec values with a small number of choices. */
export async function getListingFacets(categorySlug?: string) {
  if (site.storefrontPaused) return { brands: [], specs: [], priceMax: 0 };
  const [categories, brands] = await Promise.all([getCategories(), getBrands()]);
  const category = categorySlug ? categories.find((c) => c.slug === categorySlug) : undefined;
  let rows: { brand_id: number | null; specs: Record<string, unknown>; sale_price: number }[];
  if (category) {
    const ids = [category.id, ...categories.filter((c) => c.parent_id === category.id).map((c) => c.id)];
    rows = await query(
      `SELECT brand_id, specs, sale_price FROM public.products WHERE is_active = true AND category_id = ANY($1::bigint[]) LIMIT 1000`,
      [ids],
    );
  } else {
    rows = await query(
      `SELECT brand_id, specs, sale_price FROM public.products WHERE is_active = true LIMIT 1000`,
    );
  }

  const brandIds = new Set(rows.map((r) => r.brand_id));
  const specMap = new Map<string, Map<string, number>>();
  for (const row of rows) {
    for (const [key, value] of Object.entries((row.specs ?? {}) as Record<string, unknown>)) {
      if (typeof value !== "string") continue;
      const values = specMap.get(key) ?? new Map<string, number>();
      values.set(value, (values.get(value) ?? 0) + 1);
      specMap.set(key, values);
    }
  }
  const specs = category
    ? [...specMap.entries()]
        .filter(([, values]) => values.size >= 2 && values.size <= 10)
        .slice(0, 5)
        .map(([key, values]) => ({
          key,
          values: [...values.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count })),
        }))
    : [];

  const prices = rows.map((r) => r.sale_price ?? 0);
  return {
    brands: brands.filter((b) => brandIds.has(b.id)),
    specs,
    priceMax: prices.length ? Math.max(...prices) : 0,
  };
}

// ───────────────────────── Product page ─────────────────────────

export const getProduct = cache(async (slug: string) => {
  if (site.storefrontPaused) return null;
  const row = await queryOne<{
    id: number;
    category_id: number | null;
    brand_id: number | null;
    name: string;
    slug: string;
    sku: string | null;
    description: string | null;
    price: number;
    discount_percent: number;
    sale_price: number;
    cost_price: number | null;
    stock: number;
    specs: Record<string, string>;
    warranty_months: number;
    is_featured: boolean;
    is_active: boolean;
    offer_ends_at: string | null;
    sold_count: number;
    rating_avg: number;
    rating_count: number;
    created_at: string;
    updated_at: string;
    brand_obj_id: number | null;
    brand_obj_name: string | null;
    brand_obj_slug: string | null;
    cat_obj_id: number | null;
    cat_obj_name: string | null;
    cat_obj_slug: string | null;
    cat_obj_parent_id: number | null;
  }>(
    `SELECT
       p.*,
       b.id AS brand_obj_id, b.name AS brand_obj_name, b.slug AS brand_obj_slug,
       c.id AS cat_obj_id, c.name AS cat_obj_name, c.slug AS cat_obj_slug, c.parent_id AS cat_obj_parent_id
     FROM public.products p
     LEFT JOIN public.brands b ON b.id = p.brand_id
     LEFT JOIN public.categories c ON c.id = p.category_id
     WHERE p.slug = $1 AND p.is_active = true
     LIMIT 1`,
    [slug],
  );
  if (!row) return null;

  const images = await query<{ id: number; path: string; alt: string | null; sort_order: number }>(
    `SELECT id, path, alt, sort_order FROM public.product_images WHERE product_id = $1 ORDER BY sort_order ASC, id ASC`,
    [row.id],
  );

  return {
    id: row.id,
    category_id: row.category_id,
    brand_id: row.brand_id,
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    description: row.description,
    price: row.price,
    discount_percent: row.discount_percent,
    sale_price: row.sale_price,
    cost_price: row.cost_price,
    stock: row.stock,
    specs: (row.specs ?? {}) as Record<string, string>,
    warranty_months: row.warranty_months,
    is_featured: row.is_featured,
    is_active: row.is_active,
    offer_ends_at: row.offer_ends_at ? new Date(row.offer_ends_at).toISOString() : null,
    sold_count: row.sold_count,
    rating_avg: Number(row.rating_avg),
    rating_count: row.rating_count,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
    brand: row.brand_obj_id ? { id: row.brand_obj_id, name: row.brand_obj_name!, slug: row.brand_obj_slug! } : null,
    category: row.cat_obj_id
      ? { id: row.cat_obj_id, name: row.cat_obj_name!, slug: row.cat_obj_slug!, parent_id: row.cat_obj_parent_id }
      : null,
    product_images: images,
  };
});

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

export async function getRelatedProducts(productId: number, categoryId: number | null, limit = 4) {
  if (site.storefrontPaused) return [];
  if (!categoryId) return [];
  const rows = await query<CardRow>(
    `${CARD_SQL}
     WHERE p.is_active = true AND p.category_id = $1 AND p.id <> $2
     ORDER BY p.sold_count DESC, p.created_at DESC
     LIMIT $3`,
    [categoryId, productId, limit],
  );
  return rows.map(toCard);
}

export async function getReviews(productId: number) {
  const rows = await query<{
    id: number;
    rating: number;
    comment: string | null;
    created_at: string;
    user_id: string;
    author_name: string;
  }>(
    `SELECT id, rating, comment, created_at, user_id, author_name
     FROM public.reviews
     WHERE product_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [productId],
  );
  return rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() }));
}

/** Cards for a list of ids (cart, wishlist), keeping current price and stock from the database. */
export async function getProductCardsByIds(ids: number[]): Promise<ProductCardData[]> {
  if (site.storefrontPaused) return [];
  if (!ids.length) return [];
  const rows = await query<CardRow>(
    `${CARD_SQL} WHERE p.is_active = true AND p.id = ANY($1::bigint[])`,
    [ids],
  );
  return rows.map(toCard);
}
