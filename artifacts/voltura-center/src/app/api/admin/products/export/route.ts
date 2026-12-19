import { NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/auth";
import { recordCsvDownload } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";
const pageSize = 1000;

function csvCell(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET() {
  const supabase = await getAdminDataClient("products", "export");
  const products: {
    id: number;
    name: string;
    sku: string | null;
    price_usd: number;
    sale_price: number | null;
    discount_percent: number;
    stock: number;
    is_active: boolean;
    is_featured: boolean;
    category_id: number | null;
    brand_id: number | null;
  }[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("products")
      .select("id,name,sku,price_usd,sale_price,discount_percent,stock,is_active,is_featured,category_id,brand_id")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) return NextResponse.json({ error: "تعذر تحميل سجل المنتجات" }, { status: 500 });
    products.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }

  const productIds = products.map((product) => product.id);
  const variants: { product_id: number; color_name: string; sku: string | null; stock: number; is_active: boolean }[] = [];
  const costs = new Map<number, number>();
  for (let offset = 0; offset < productIds.length; offset += 500) {
    const ids = productIds.slice(offset, offset + 500);
    const [{ data: variantData, error: variantError }, { data: costData, error: costError }] = await Promise.all([
      supabase.from("product_variants").select("product_id,color_name,sku,stock,is_active").in("product_id", ids).order("product_id").order("id"),
      supabase.from("product_costs").select("product_id,cost_usd").in("product_id", ids),
    ]);
    if (variantError || costError) return NextResponse.json({ error: "تعذر تحميل ألوان المنتجات أو تكلفتها" }, { status: 500 });
    variants.push(...(variantData ?? []));
    for (const cost of costData ?? []) costs.set(cost.product_id, Number(cost.cost_usd));
  }

  const categoryIds = [...new Set(products.flatMap((product) => product.category_id === null ? [] : [product.category_id]))];
  const brandIds = [...new Set(products.flatMap((product) => product.brand_id === null ? [] : [product.brand_id]))];
  const [categoriesResponse, brandsResponse, settingsResponse] = await Promise.all([
    categoryIds.length ? supabase.from("categories").select("id,name").in("id", categoryIds) : Promise.resolve({ data: [], error: null }),
    brandIds.length ? supabase.from("brands").select("id,name").in("id", brandIds) : Promise.resolve({ data: [], error: null }),
    supabase.from("store_settings").select("usd_to_lyd").eq("id", 1).maybeSingle(),
  ]);
  if (categoriesResponse.error || brandsResponse.error || settingsResponse.error) {
    return NextResponse.json({ error: "تعذر تحميل أسماء الأقسام والماركات وسعر الصرف" }, { status: 500 });
  }
  const categories = new Map((categoriesResponse.data ?? []).map((category) => [category.id, category.name]));
  const brands = new Map((brandsResponse.data ?? []).map((brand) => [brand.id, brand.name]));
  const rate = Number(settingsResponse.data?.usd_to_lyd ?? 0);
  const variantsByProduct = new Map<number, typeof variants>();
  for (const variant of variants) variantsByProduct.set(variant.product_id, [...(variantsByProduct.get(variant.product_id) ?? []), variant]);

  const rows: unknown[][] = [[
    "معرّف المنتج", "اسم المنتج", "SKU", "القسم", "الماركة", "اللون", "SKU اللون", "حالة اللون",
    "المخزون", "سعر البيع بالدولار", "سعر البيع بالدينار", "نسبة الخصم",
    "تكلفة الوحدة بالدولار", "الحالة", "مميز",
  ]];
  for (const product of products) {
    const productVariants = variantsByProduct.get(product.id) ?? [];
    const rowsForProduct = productVariants.length ? productVariants : [null];
    for (const variant of rowsForProduct) {
      const saleLyd = Number(product.sale_price ?? product.price_usd * rate);
      rows.push([
        product.id,
        product.name,
        product.sku,
        categories.get(product.category_id ?? -1) ?? "",
        brands.get(product.brand_id ?? -1) ?? "",
        variant?.color_name ?? "",
        variant?.sku ?? "",
        variant ? (variant.is_active ? "متاح" : "مخفي") : "",
        variant?.stock ?? product.stock,
        product.price_usd,
        saleLyd,
        product.discount_percent,
        costs.get(product.id) ?? "",
        product.is_active ? "ظاهر" : "مخفي",
        product.is_featured ? "نعم" : "لا",
      ]);
    }
  }
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());
  await recordCsvDownload("products", {}, `products-${today}.csv`);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="products-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
