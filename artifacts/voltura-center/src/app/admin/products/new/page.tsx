import { getAdminOptions } from "@/lib/admin-data";
import { getUsdRate } from "@/lib/currency-server";
import { AdminPageHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/product-form";
import { requireAdminPermission } from "@/lib/auth";

export const metadata = { title: "منتج جديد" };

export default async function NewProductPage() {
  const current = await requireAdminPermission("products", "create");
  const [{ categories, brands }, rate] = await Promise.all([getAdminOptions("create"), getUsdRate()]);
  return (
    <div>
      <AdminPageHeader title="منتج جديد" />
      <ProductForm
        id={null}
        rate={rate}
        categories={categories}
        brands={brands}
        isOwner={current.isOwner}
        canEdit
        defaults={{
          name: "",
          slug: "",
          sku: "",
          categoryId: "" as unknown as number,
          brandId: "" as unknown as number,
          description: "",
          priceUsd: "" as unknown as number,
          discountPercent: 0,
          quantityOfferQuantity: null,
          quantityOfferPriceUsd: null,
          costUsd: "" as unknown as number,
          stock: 0,
          reorderThreshold: 3,
          variants: [],
          warrantyMonths: 0,
          offerEndsAt: "",
          isFeatured: false,
          isActive: true,
          showStockQuantity: false,
          showInComingSoon: false,
          specs: [],
          images: [],
        }}
      />
    </div>
  );
}
