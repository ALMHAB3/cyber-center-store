import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { createServiceRoleClient } from "./supabase/service-role";
import { normalizeSearch } from "./format";
import type { DeliveryRegion } from "./site";
import type { Database } from "./supabase/database.types";
import type { ComboOffer } from "./combo-offers";
import type { QuantityOfferTier } from "./quantity-offers";

export type Category = Database["public"]["Tables"]["categories"]["Row"];
export type Brand = Database["public"]["Tables"]["brands"]["Row"];

const CARD_SELECT =
  "id, name, slug, price, sale_price, price_usd, discount_percent, quantity_offer_min_quantity, quantity_offer_price_usd, stock, unassigned_stock, rating_avg, rating_count, sold_count, is_featured, show_stock_quantity, offer_ends_at, created_at, brand:brands(name, slug), product_images(path, sort_order), product_variants(id)";

type CardRow = {
  id: number;
  name: string;
  slug: string;
  price: number;
  sale_price: number;
  price_usd: number;
  discount_percent: number;
  quantity_offer_min_quantity: number | null;
  quantity_offer_price_usd: number | null;
  quantity_offer_tiers?: unknown;
  stock: number;
  unassigned_stock: number;
  rating_avg: number;
  rating_count: number;
  sold_count: number;
  is_featured: boolean;
  show_stock_quantity: boolean;
  offer_ends_at: string | null;
  created_at: string;
  brand: { name: string; slug: string } | null;
  product_images: { path: string; sort_order: number }[];
  product_variants: { id: number }[];
};

export type ProductCardData = Omit<CardRow, "product_images" | "product_variants"> & {
  image: string | null;
  has_variants: boolean;
  quantity_offer_tiers: QuantityOfferTier[];
};

export function normalizeQuantityOffers(value: unknown, legacyQuantity: number | null, legacyPriceUsd: number | null): QuantityOfferTier[] {
  const parsed = Array.isArray(value)
    ? value.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const quantity = Number((entry as Record<string, unknown>).quantity);
        const priceUsd = Number((entry as Record<string, unknown>).priceUsd);
        return Number.isInteger(quantity) && quantity >= 2 && Number.isFinite(priceUsd) && priceUsd > 0
          ? [{ quantity, priceUsd }]
          : [];
      })
    : [];
  if (parsed.length || !legacyQuantity || !legacyPriceUsd) return parsed.sort((a, b) => a.quantity - b.quantity);
  return [{ quantity: legacyQuantity, priceUsd: Number(legacyPriceUsd) }];
}

function toCard(row: CardRow): ProductCardData {
  const { product_images, product_variants, ...rest } = row;
  const first = [...(product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];
  return {
    ...rest,
    rating_avg: Number(rest.rating_avg),
    price_usd: Number(rest.price_usd),
    quantity_offer_price_usd: rest.quantity_offer_price_usd === null ? null : Number(rest.quantity_offer_price_usd),
    quantity_offer_tiers: normalizeQuantityOffers(rest.quantity_offer_tiers, rest.quantity_offer_min_quantity, rest.quantity_offer_price_usd),
    image: first?.path ?? null,
    has_variants: Boolean(product_variants?.length),
  };
}

async function getQuantityOfferTiersByProduct(ids: number[]) {
  if (!ids.length) return new Map<number, unknown>();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("id,quantity_offer_tiers")
    .in("id", ids);
  if (error) return new Map<number, unknown>();
  return new Map((data ?? []).map((row) => [row.id, row.quantity_offer_tiers]));
}

async function toCards(rows: CardRow[]): Promise<ProductCardData[]> {
  const tiers = await getQuantityOfferTiersByProduct(rows.map((row) => row.id));
  return rows.map((row) => toCard({ ...row, quantity_offer_tiers: tiers.get(row.id) }));
}

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export async function getCategoryTree() {
  const all = await getCategories();
  const roots = all.filter((c) => c.parent_id === null);
  return roots.map((root) => ({ ...root, children: all.filter((c) => c.parent_id === root.id) }));
}

export const getBrands = cache(async (): Promise<Brand[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("brands").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export async function getBanners() {
  const supabase = await createClient();
  const { data } = await supabase.from("banners").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
}

export async function getCities() {
  const supabase = await createClient();
  const { data } = await supabase.from("cities").select("id, name, region").eq("is_active", true).order("sort_order");
  // The database restricts region to these three values (check constraint).
  return (data ?? []) as { id: number; name: string; region: DeliveryRegion }[];
}

export async function getProductCards(
  kind: "featured" | "latest" | "offers" | "bestsellers",
  limit = 8,
): Promise<ProductCardData[]> {
  const supabase = await createClient();
  let query = supabase.from("products").select(CARD_SELECT).eq("is_active", true);
  if (kind === "featured") query = query.eq("is_featured", true).order("created_at", { ascending: false });
  if (kind === "latest") query = query.order("created_at", { ascending: false });
  if (kind === "offers") {
    query = query
      .gt("discount_percent", 0)
      .is("quantity_offer_min_quantity", null)
      .is("quantity_offer_price_usd", null)
      .gt("stock", 0)
      .order("discount_percent", { ascending: false });
  }
  if (kind === "bestsellers") query = query.gt("sold_count", 0).order("sold_count", { ascending: false }).order("created_at", { ascending: false });
  const { data } = await query.limit(limit);
  return toCards((data ?? []) as unknown as CardRow[]);
}

export const getQuantityOfferProducts = cache(async (limit = 6): Promise<ProductCardData[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select(CARD_SELECT)
    .eq("is_active", true)
    .not("quantity_offer_min_quantity", "is", null)
    .gt("stock", 0)
    .order("quantity_offer_min_quantity", { ascending: true })
    .limit(limit);
  return toCards((data ?? []) as unknown as CardRow[]);
});

export async function getComingSoonProducts(limit = 6) {
  const supabase = createServiceRoleClient();
  const { data } = await supabase
    .from("products")
    .select("id,name,brand:brands(name),product_images(path,sort_order)")
    .eq("is_active", false)
    .eq("show_in_coming_soon", true)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as unknown as {
    id: number;
    name: string;
    brand: { name: string } | null;
    product_images: { path: string; sort_order: number }[];
  }[]).map((product) => ({
    id: product.id,
    name: product.name,
    brandName: product.brand?.name ?? null,
    image: [...(product.product_images ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)[0]?.path ?? null,
  }));
}

/** The earliest offer end date among discounted products, for the home page countdown. */
export async function getNextOfferEnd(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("offer_ends_at")
    .eq("is_active", true)
    .gt("discount_percent", 0)
    .gt("offer_ends_at", new Date().toISOString())
    .order("offer_ends_at")
    .limit(1)
    .maybeSingle();
  return data?.offer_ends_at ?? null;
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

/** `rate` is set when the visitor browses in dollars: min/max are then dollar amounts. */
export async function getListing(params: ListingParams, rate?: number) {
  const supabase = await createClient();
  const [categories, brands] = await Promise.all([getCategories(), getBrands()]);

  let categoryIds: number[] | undefined;
  const category = params.categorySlug ? categories.find((c) => c.slug === params.categorySlug) : undefined;
  if (category) {
    categoryIds = [category.id, ...categories.filter((c) => c.parent_id === category.id).map((c) => c.id)];
  }

  let query = supabase.from("products").select(CARD_SELECT, { count: "exact" }).eq("is_active", true);

  if (categoryIds) query = query.in("category_id", categoryIds);
  if (params.q) {
    const term = normalizeSearch(params.q).replace(/[%_,()*\\]/g, " ").trim();
    if (term) query = query.ilike("search_text", `%${term}%`);
  }
  if (params.brands.length) {
    const ids = brands.filter((b) => params.brands.includes(b.slug)).map((b) => b.id);
    query = query.in("brand_id", ids.length ? ids : [-1]);
  }
  const toLyd = (v: number) => (rate ? Math.round(v * rate) : v);
  if (params.min !== undefined) query = query.gte("sale_price", toLyd(params.min));
  if (params.max !== undefined) query = query.lte("sale_price", toLyd(params.max));
  if (params.inStock) query = query.gt("stock", 0);
  if (params.offers) query = query.or("discount_percent.gt.0,quantity_offer_min_quantity.not.is.null");
  for (const [key, value] of Object.entries(params.spec)) {
    query = query.contains("specs", { [key]: value });
  }

  switch (params.sort) {
    case "price_asc":
      query = query.order("sale_price", { ascending: true });
      break;
    case "price_desc":
      query = query.order("sale_price", { ascending: false });
      break;
    case "popular":
      query = query.order("sold_count", { ascending: false });
      break;
    case "rating":
      query = query.order("rating_avg", { ascending: false }).order("rating_count", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  query = query.order("id", { ascending: false });

  const from = (params.page - 1) * PAGE_SIZE;
  const { data, count } = await query.range(from, from + PAGE_SIZE - 1);

  return {
    category: category ?? null,
    products: await toCards((data ?? []) as unknown as CardRow[]),
    total: count ?? 0,
    pages: Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE)),
  };
}

/** Filter options for a listing: brands present and spec values with a small number of choices. */
export async function getListingFacets(categorySlug?: string) {
  const supabase = await createClient();
  const [categories, brands] = await Promise.all([getCategories(), getBrands()]);
  let query = supabase.from("products").select("brand_id, specs, sale_price").eq("is_active", true).limit(1000);
  const category = categorySlug ? categories.find((c) => c.slug === categorySlug) : undefined;
  if (category) {
    query = query.in("category_id", [category.id, ...categories.filter((c) => c.parent_id === category.id).map((c) => c.id)]);
  }
  const { data } = await query;
  const rows = data ?? [];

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
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select(
      "id,category_id,brand_id,name,slug,sku,description,price,sale_price,price_usd,discount_percent,quantity_offer_min_quantity,quantity_offer_price_usd,stock,unassigned_stock,specs,warranty_months,is_featured,is_active,offer_ends_at,sold_count,rating_avg,rating_count,show_stock_quantity,created_at,updated_at,search_text,brand:brands(id, name, slug), category:categories(id, name, slug, parent_id), product_images(id, path, alt, sort_order), product_variants(id, color_name, color_hex, image_path, stock, is_active)",
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (!data) return null;
  const offerTiers = await getQuantityOfferTiersByProduct([data.id]);
  return {
    ...data,
    rating_avg: Number(data.rating_avg),
    price_usd: Number(data.price_usd),
    quantity_offer_price_usd: data.quantity_offer_price_usd === null ? null : Number(data.quantity_offer_price_usd),
    quantity_offer_tiers: normalizeQuantityOffers(
      offerTiers.get(data.id),
      data.quantity_offer_min_quantity,
      data.quantity_offer_price_usd === null ? null : Number(data.quantity_offer_price_usd),
    ),
    specs: (data.specs ?? {}) as Record<string, string>,
    product_images: [...(data.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  };
});

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

export async function getRelatedProducts(productId: number, categoryId: number | null, limit = 4) {
  if (!categoryId) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select(CARD_SELECT)
    .eq("is_active", true)
    .eq("category_id", categoryId)
    .neq("id", productId)
    .order("sold_count", { ascending: false })
    .limit(limit);
  return toCards((data ?? []) as unknown as CardRow[]);
}

export async function getReviews(productId: number) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reviews")
    .select("id, rating, comment, created_at, user_id, author_name")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(50);
  return data ?? [];
}

/** Cards for a list of ids (cart, wishlist), keeping current price and stock from the database. */
export async function getProductCardsByIds(ids: number[]): Promise<ProductCardData[]> {
  if (!ids.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("products").select(CARD_SELECT).in("id", ids).eq("is_active", true);
  return toCards((data ?? []) as unknown as CardRow[]);
}

export const getComboOffers = cache(async (): Promise<ComboOffer[]> => {
  const supabase = await createClient();
  const { data: offers, error: offersError } = await supabase
    .from("bundle_offers")
    .select("id,name,description,price_lyd,price_usd,starts_at,ends_at,is_active")
    .eq("is_active", true)
    .order("id", { ascending: true });
  if (offersError || !offers?.length) return [];

  const offerIds = offers.map((offer) => offer.id);
  const { data: rows, error: itemsError } = await supabase
    .from("bundle_offer_items")
    .select("id,bundle_id,product_id,variant_id,quantity")
    .in("bundle_id", offerIds)
    .order("id", { ascending: true });
  if (itemsError || !rows?.length) return [];

  const productIds = [...new Set(rows.map((row) => row.product_id))];
  const [products, variantsResult] = await Promise.all([
    getProductCardsByIds(productIds),
    productIds.length
      ? supabase
          .from("product_variants")
          .select("id,product_id,color_name,color_hex,image_path,stock")
          .in("product_id", productIds)
          .eq("is_active", true)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const productMap = new Map(products.map((product) => [product.id, product]));
  const variantsByProduct = new Map<number, NonNullable<ComboOffer["items"][number]["product"]["variants"]>>();
  for (const variant of variantsResult.data ?? []) {
    const productVariants = variantsByProduct.get(variant.product_id) ?? [];
    productVariants.push(variant);
    variantsByProduct.set(variant.product_id, productVariants);
  }
  const itemsByOffer = new Map<number, ComboOffer["items"]>();
  const expectedItemCounts = new Map<number, number>();

  for (const row of rows) {
    expectedItemCounts.set(row.bundle_id, (expectedItemCounts.get(row.bundle_id) ?? 0) + 1);
    const product = productMap.get(row.product_id);
    if (!product) continue;
    const items = itemsByOffer.get(row.bundle_id) ?? [];
    items.push({
      id: row.id,
      productId: row.product_id,
      variantId: null,
      quantity: row.quantity,
      product: {
        ...product,
        stock: product.unassigned_stock + (variantsByProduct.get(product.id) ?? [])
          .reduce((total, variant) => total + variant.stock, 0),
        variants: variantsByProduct.get(product.id) ?? [],
      },
    });
    itemsByOffer.set(row.bundle_id, items);
  }

  return offers.flatMap((offer) => {
    const items = itemsByOffer.get(offer.id) ?? [];
    if (items.length < 2 || items.length !== expectedItemCounts.get(offer.id)) return [];
    return [{
      id: offer.id,
      name: offer.name,
      description: offer.description,
      priceLyd: offer.price_lyd,
      priceUsd: Number(offer.price_usd),
      startsAt: offer.starts_at,
      endsAt: offer.ends_at,
      isActive: offer.is_active,
      items,
    }];
  });
});
