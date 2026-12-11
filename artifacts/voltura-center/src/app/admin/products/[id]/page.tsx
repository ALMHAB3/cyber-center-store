import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { query, queryOne } from "@/lib/db";
import { getAdminOptions } from "@/lib/admin-data";
import { AdminPageHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";
import { DeleteButton } from "@/components/admin/delete-button";
import { deleteProduct } from "@/app/actions/admin";

export const metadata = { title: "تعديل منتج" };

function toLocalInput(iso: string | Date | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [p, images, options] = await Promise.all([
    queryOne<{
      id: number;
      name: string;
      slug: string;
      sku: string | null;
      category_id: number | null;
      brand_id: number | null;
      description: string | null;
      price: number;
      discount_percent: number;
      cost_price: number | null;
      stock: number;
      warranty_months: number;
      offer_ends_at: string | Date | null;
      is_featured: boolean;
      is_active: boolean;
      specs: Record<string, string>;
    }>(`SELECT * FROM public.products WHERE id = $1 LIMIT 1`, [id]),
    query<{ path: string; sort_order: number }>(
      `SELECT path, sort_order FROM public.product_images WHERE product_id = $1 ORDER BY sort_order ASC, id ASC`,
      [id],
    ),
    getAdminOptions(),
  ]);
  if (!p) notFound();

  return (
    <div>
      <AdminPageHeader
        title={p.name}
        actions={
          <>
            <Link href={`/product/${p.slug}`} target="_blank" className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold text-primary-strong hover:bg-surface-2">
              <ExternalLink size={14} aria-hidden /> عرض في المتجر
            </Link>
            <DeleteButton onDelete={deleteProduct.bind(null, p.id)} redirectTo="/admin/products" />
          </>
        }
      />
      <ProductForm
        id={p.id}
        categories={options.categories}
        brands={options.brands}
        defaults={{
          name: p.name,
          slug: p.slug,
          sku: p.sku ?? "",
          categoryId: p.category_id ?? ("" as unknown as number),
          brandId: p.brand_id ?? ("" as unknown as number),
          description: p.description ?? "",
          price: p.price,
          discountPercent: p.discount_percent,
          costPrice: p.cost_price ?? ("" as unknown as number),
          stock: p.stock,
          warrantyMonths: p.warranty_months,
          offerEndsAt: toLocalInput(p.offer_ends_at),
          isFeatured: p.is_featured,
          isActive: p.is_active,
          specs: Object.entries((p.specs ?? {}) as Record<string, string>).map(([key, value]) => ({ key, value: String(value) })),
          images: images.map((i) => ({ path: i.path })),
        }}
      />
    </div>
  );
}
