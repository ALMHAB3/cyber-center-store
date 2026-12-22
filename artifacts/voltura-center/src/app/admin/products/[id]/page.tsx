import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { getAdminOptions } from "@/lib/admin-data";
import { normalizeQuantityOffers } from "@/lib/queries";
import { getUsdRate } from "@/lib/currency-server";
import { AdminPageHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";
import { DeleteButton } from "@/components/admin/delete-button";
import { deleteProduct } from "@/app/actions/admin";
import { hasAdminPermission } from "@/lib/admin-permissions";

export const metadata = { title: "تعديل منتج" };

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const current = await requireAdminPermission("products", "view");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const supabase = await getAdminDataClient("products");
  const [{ data: p }, { data: cost }, options, rate] = await Promise.all([
    supabase
      .from("products")
      .select("*, product_images(path, sort_order), product_variants(id, color_name, color_hex, sku, image_path, stock, is_active)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("product_costs").select("cost_usd").eq("product_id", id).maybeSingle(),
    getAdminOptions(hasAdminPermission(current.profile?.admin_permissions, "products", "edit") ? "edit" : "view"),
    getUsdRate(),
  ]);
  if (!p) notFound();

  return (
    <div>
      <AdminPageHeader
        title={p.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/inventory?product=${id}`} className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold text-primary-strong hover:bg-surface-2">
              حركة المخزون
            </Link>
            <Link href={`/product/${p.slug}`} target="_blank" className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold text-primary-strong hover:bg-surface-2">
              <ExternalLink size={14} aria-hidden /> عرض في المتجر
            </Link>
            {hasAdminPermission(current.profile?.admin_permissions, "products", "delete") && (
              <DeleteButton onDelete={deleteProduct.bind(null, p.id)} redirectTo="/admin/products" />
            )}
          </div>
        }
      />
      <ProductForm
        id={p.id}
        rate={rate}
        categories={options.categories}
        brands={options.brands}
        isOwner={current.isOwner}
        canEdit={hasAdminPermission(current.profile?.admin_permissions, "products", "edit")}
        defaults={{
          name: p.name,
          slug: p.slug,
          sku: p.sku ?? "",
          categoryId: p.category_id ?? ("" as unknown as number),
          brandId: p.brand_id ?? ("" as unknown as number),
          description: p.description ?? "",
          priceUsd: Number(p.price_usd),
          discountPercent: p.discount_percent,
          quantityOffers: normalizeQuantityOffers(
            p.quantity_offer_tiers,
            p.quantity_offer_min_quantity,
            p.quantity_offer_price_usd === null ? null : Number(p.quantity_offer_price_usd),
          ),
          costUsd: cost ? Number(cost.cost_usd) : ("" as unknown as number),
          stock: p.unassigned_stock,
          reorderThreshold: p.reorder_threshold ?? 3,
          variants: (p.product_variants ?? [])
            .filter((variant) => variant.is_active)
            .map((variant) => ({
              variantId: variant.id,
              colorName: variant.color_name,
              colorHex: variant.color_hex,
              sku: variant.sku ?? "",
              imagePath: variant.image_path,
              stock: variant.stock,
            })),
          warrantyMonths: p.warranty_months,
          offerEndsAt: toLocalInput(p.offer_ends_at),
          isFeatured: p.is_featured,
          isActive: p.is_active,
          showStockQuantity: p.show_stock_quantity,
          showInComingSoon: p.show_in_coming_soon,
          specs: Object.entries((p.specs ?? {}) as Record<string, string>).map(([key, value]) => ({ key, value: String(value) })),
          images: [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).map((i) => ({ path: i.path })),
        }}
      />
    </div>
  );
}
