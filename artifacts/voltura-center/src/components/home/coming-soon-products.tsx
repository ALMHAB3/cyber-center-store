import Image from "next/image";
import { Package } from "lucide-react";
import { imageUrl } from "@/lib/images";

type ComingSoonProduct = {
  id: number;
  name: string;
  brandName: string | null;
  image: string | null;
};

export function ComingSoonProducts({ products }: { products: ComingSoonProduct[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((product) => {
        const src = imageUrl(product.image);
        return (
          <article
            key={product.id}
            className="overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="relative aspect-[4/3] bg-surface-2">
              {src ? (
                <Image
                  src={src}
                  alt={product.name}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  className="object-contain p-3"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-muted">
                  <Package size={36} aria-hidden />
                </div>
              )}
              <span className="absolute start-2 top-2 rounded-full bg-foreground px-2.5 py-1 text-xs font-semibold text-background">
                قادم قريباً
              </span>
            </div>
            <div className="p-3">
              {product.brandName && <p className="text-xs text-muted">{product.brandName}</p>}
              <h3 className="mt-1 line-clamp-2 text-sm font-semibold">{product.name}</h3>
            </div>
          </article>
        );
      })}
    </div>
  );
}
