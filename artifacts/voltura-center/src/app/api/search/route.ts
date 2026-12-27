import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Instant search suggestions for the header search box. */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ results: [] });

  const supabase = await createClient();
  const { data } = await supabase.rpc("search_products", { p_query: q, p_limit: 6 });
  const products = data ?? [];
  const productIds = products.map((product) => product.id);
  const { data: images } = productIds.length
    ? await supabase
        .from("product_images")
        .select("product_id,path,sort_order")
        .in("product_id", productIds)
    : { data: [] };
  const imagesByProduct = new Map<number, { path: string; sort_order: number }[]>();
  for (const image of images ?? []) {
    const productImages = imagesByProduct.get(image.product_id) ?? [];
    productImages.push({ path: image.path, sort_order: image.sort_order });
    imagesByProduct.set(image.product_id, productImages);
  }

  const results = products.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: p.price,
    salePrice: p.sale_price,
    priceUsd: Number(p.price_usd),
    discountPercent: p.discount_percent,
    image: [...(imagesByProduct.get(p.id) ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.path ?? null,
  }));
  return NextResponse.json({ results });
}
