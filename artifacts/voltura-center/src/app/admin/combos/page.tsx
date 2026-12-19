import { AdminPageHeader } from "@/components/admin/ui";
import { ComboOfferManager, type ComboAdminOffer, type ComboAdminProduct } from "@/components/admin/combo-offer-manager";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";

export const metadata = { title: "عروض الكومبو" };

type ProductRow = {
  id: number;
  name: string;
  price: number;
  sale_price: number;
  price_usd: number;
  discount_percent: number;
  unassigned_stock: number;
  is_active: boolean;
  product_variants: { id: number; color_name: string; stock: number; is_active: boolean }[];
};

type OfferRow = {
  id: number;
  name: string;
  description: string | null;
  price_lyd: number;
  price_usd: number;
  is_active: boolean;
};

type OfferItemRow = {
  id: number;
  bundle_id: number;
  product_id: number;
  variant_id: number | null;
  quantity: number;
};

export default async function CombosPage() {
  const current = await requireAdminPermission("combos", "view");
  const supabase = await getAdminDataClient("combos");
  const [productsResult, offersResult, itemsResult] = await Promise.all([
    supabase
      .from("products")
      .select("id,name,price,sale_price,price_usd,discount_percent,unassigned_stock,is_active,product_variants(id,color_name,stock,is_active)")
      .order("name"),
    supabase
      .from("bundle_offers")
      .select("id,name,description,price_lyd,price_usd,is_active")
      .order("created_at", { ascending: false }),
    supabase
      .from("bundle_offer_items")
      .select("id,bundle_id,product_id,variant_id,quantity")
      .order("id"),
  ]);
  if (productsResult.error || offersResult.error || itemsResult.error) {
    throw new Error("تعذّر تحميل بيانات عروض الكومبو.");
  }

  const rows = (productsResult.data ?? []) as unknown as ProductRow[];
  const products: ComboAdminProduct[] = rows
    .filter((product) => product.is_active)
    .map((product) => ({
      id: product.id,
      name: product.name,
      price: product.price,
      sale_price: product.sale_price,
      price_usd: Number(product.price_usd),
      discount_percent: product.discount_percent,
      unassigned_stock: product.unassigned_stock,
      variants: product.product_variants
        .filter((variant) => variant.is_active)
        .map(({ id, color_name, stock }) => ({ id, color_name, stock })),
    }));
  const productMap = new Map(rows.map((product) => [product.id, product]));
  const variantNameMap = new Map(rows.flatMap((product) =>
    product.product_variants.map((variant) => [variant.id, variant.color_name] as const),
  ));
  const itemRows = (itemsResult.data ?? []) as OfferItemRow[];
  const offers: ComboAdminOffer[] = ((offersResult.data ?? []) as OfferRow[]).map((offer) => ({
    ...offer,
    price_usd: Number(offer.price_usd),
    items: itemRows
      .filter((item) => item.bundle_id === offer.id)
      .flatMap((item) => {
        const product = productMap.get(item.product_id);
        if (!product) return [];
        return [{
          productId: item.product_id,
          variantId: item.variant_id,
          quantity: item.quantity,
          productName: product.name,
          variantName: item.variant_id === null ? null : variantNameMap.get(item.variant_id) ?? null,
        }];
      }),
  }));

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="عروض الكومبو"
        description="اجمع منتجات معاً وحدد سعر عرض بالدينار والدولار. يطبّق الخصم تلقائياً عند اكتمال مكونات العرض في السلة."
      />
      <ComboOfferManager
        products={products}
        offers={offers}
        permissions={{
          create: hasAdminPermission(current.profile?.admin_permissions, "combos", "create"),
          edit: hasAdminPermission(current.profile?.admin_permissions, "combos", "edit"),
          deactivate: hasAdminPermission(current.profile?.admin_permissions, "combos", "delete"),
        }}
      />
    </div>
  );
}
