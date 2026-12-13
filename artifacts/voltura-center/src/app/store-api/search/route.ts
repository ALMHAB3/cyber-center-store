import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { normalizeSearch } from "@/lib/format";
import { imageUrl } from "@/lib/images";
import { site } from "@/lib/site";

export async function GET(request: Request) {
  if (site.storefrontPaused) return NextResponse.json({ results: [] });
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const term = normalizeSearch(q).replace(/[%_,()*\\]/g, " ").trim();
  if (term.length < 2) return NextResponse.json({ results: [] });

  const tokens = term.split(/\s+/).filter(Boolean).slice(0, 5);
  const whereParts = tokens.map((_, i) => `p.search_text ILIKE $${i + 1}`);
  const params = tokens.map((t) => `%${t}%`);

  const rows = await query<{
    id: number;
    name: string;
    slug: string;
    price: number;
    sale_price: number;
    discount_percent: number;
    stock: number;
    image: string | null;
  }>(
    `SELECT
       p.id, p.name, p.slug, p.price, p.sale_price, p.discount_percent, p.stock,
       (
         SELECT pi.path
         FROM public.product_images pi
         WHERE pi.product_id = p.id
         ORDER BY pi.sort_order ASC, pi.id ASC
         LIMIT 1
       ) AS image
     FROM public.products p
     WHERE p.is_active = true AND (${whereParts.join(" AND ")})
     ORDER BY (p.search_text ILIKE $1) DESC, p.sold_count DESC, p.created_at DESC
     LIMIT 8`,
    params,
  );

  return NextResponse.json({
    results: rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price,
      salePrice: p.sale_price,
      discountPercent: p.discount_percent,
      stock: p.stock,
      image: imageUrl(p.image),
    })),
  });
}
