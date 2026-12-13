import Image from "next/image";
import type { ProductCardData } from "@/lib/queries";
import { imageUrl } from "@/lib/images";
import { Price } from "@/components/ui/price";

export function PausedCatalog({ products }: { products: ProductCardData[] }) {
  if (!products.length) return null;

  return (
    <section className="w-full" aria-labelledby="paused-catalog-heading">
      <div className="mb-5 text-start">
        <p className="text-sm font-semibold text-primary-strong">تصفح الكتالوج</p>
        <h2 id="paused-catalog-heading" className="mt-1 text-2xl font-bold text-foreground">
          المنتجات المتوفرة
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          المنتجات معروضة للاطلاع فقط. استقبال الطلبات غير متاح حالياً.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => {
          const src = imageUrl(product.image);
          return (
            <article
              key={product.id}
              className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface"
            >
              <div className="relative aspect-square bg-surface-2">
                {src ? (
                  <Image
                    src={src}
                    alt={product.name}
                    fill
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-muted">لا توجد صورة</div>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                {product.brand && (
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-strong">
                    {product.brand.name}
                  </span>
                )}
                <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-foreground">
                  {product.name}
                </h3>
                <Price price={product.price} salePrice={product.sale_price} size="sm" className="mt-auto" />
                <span className="text-xs text-muted">الشراء غير متاح حالياً</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
