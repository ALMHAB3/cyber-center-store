"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { Gallery } from "@/components/product/gallery";
import { PurchasePanel } from "@/components/product/purchase-panel";
import { imageUrl } from "@/lib/images";
import { cn } from "@/lib/cn";

type ProductImage = { id: number; path: string; alt: string | null };
type ProductVariant = {
  id: number;
  color_name: string;
  color_hex: string;
  image_path: string;
  stock: number;
};

export function ProductVariantExperience({
  productId,
  productName,
  images,
  variants,
  unassignedStock,
  showStockQuantity,
  details,
  footer,
}: {
  productId: number;
  productName: string;
  images: ProductImage[];
  variants: ProductVariant[];
  unassignedStock: number;
  showStockQuantity: boolean;
  details: ReactNode;
  footer: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(variants[0]?.id ?? null);
  const selected = variants.find((variant) => variant.id === selectedId) ?? null;
  const stock = selected?.stock ?? unassignedStock;
  const galleryImages = selected
    ? [
        { id: -selected.id, path: selected.image_path, alt: `${productName} - ${selected.color_name}` },
        ...images.filter((image) => image.path !== selected.image_path),
      ]
    : images;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
      <Gallery key={selected?.id ?? "unassigned"} images={galleryImages} name={productName} />
      <div className="flex flex-col gap-5">
        {details}

        {variants.length > 0 && (
          <section aria-labelledby="product-color-label" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="product-color-label" className="text-sm font-semibold">اختر اللون</h2>
              <p className="text-sm text-muted">
                اللون المحدد: <span className="font-semibold text-foreground">{selected?.color_name ?? "مخزون بدون لون محدد"}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {variants.map((variant) => {
                const active = selected?.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(variant.id)}
                    className={cn(
                      "flex w-20 flex-col items-center gap-1.5 rounded-xl border-2 p-1.5 text-xs font-semibold transition",
                      active ? "border-primary-strong bg-primary/10" : "border-border hover:border-primary-strong/50",
                    )}
                    style={{ borderColor: active ? variant.color_hex : undefined }}
                  >
                    <span className="relative size-14 overflow-hidden rounded-lg bg-surface-2">
                      <Image src={imageUrl(variant.image_path)!} alt="" fill sizes="56px" className="object-cover" />
                    </span>
                    <span className="line-clamp-1 w-full text-center">{variant.color_name}</span>
                    {(showStockQuantity || variant.stock <= 0) && (
                      <span className="num text-[10px] text-muted">
                        {variant.stock > 0 ? `متوفر ${variant.stock}` : "نفد"}
                      </span>
                    )}
                  </button>
                );
              })}
              {unassignedStock > 0 && (
                <button
                  type="button"
                  aria-pressed={selected === null}
                  onClick={() => setSelectedId(null)}
                  className={cn(
                    "flex w-20 flex-col items-center gap-1.5 rounded-xl border-2 p-1.5 text-xs font-semibold transition",
                    selected === null ? "border-primary-strong bg-primary/10" : "border-border hover:border-primary-strong/50",
                  )}
                >
                  <span className="flex size-14 items-center justify-center rounded-lg border border-dashed border-border bg-surface-2 text-[10px] text-muted">
                    بدون لون
                  </span>
                  <span className="line-clamp-1 w-full text-center">مخزون سابق</span>
                  {showStockQuantity && <span className="num text-[10px] text-muted">متوفر {unassignedStock}</span>}
                </button>
              )}
            </div>
          </section>
        )}

        {(showStockQuantity || stock <= 0) && (
          <p className="num text-sm text-muted">
            {stock > 0 ? `المتوفر من هذا الاختيار: ${stock} قطعة` : "هذا الاختيار غير متوفر حالياً"}
          </p>
        )}
        <PurchasePanel
          productId={productId}
          stock={stock}
          variantId={selected?.id ?? null}
          variantName={selected?.color_name}
        />
        {footer}
      </div>
    </div>
  );
}
