"use client";

import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useCart } from "@/components/store/cart-provider";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMoney } from "@/components/store/currency-provider";
import { imageUrl } from "@/lib/images";
import { deliveryNote } from "@/lib/site";
import { useCartProducts } from "./use-cart-products";

export function CartView() {
  const { setQuantity, remove, selectVariant, lines } = useCart();
  const {
    items,
    loading,
    subtotalDisplay,
    discountDisplay,
    comboSavingsDisplay,
    comboSavingsLyd,
    comboSavingsUsd,
    quantityOfferSavingsDisplay,
    saleDisplayWithCombos,
    stockIssues,
  } = useCartProducts();
  const money = useMoney();
  const appliedCombos = money.currency === "USD" ? comboSavingsUsd.applied : comboSavingsLyd.applied;

  if (loading && !items.length && lines.length) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]" aria-busy="true">
        <div className="flex flex-col gap-3">
          {lines.map((l) => (
            <Skeleton key={`${l.productId}:${l.variantId ?? "none"}`} className="h-32" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!lines.length) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-border bg-surface px-4 py-20 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-surface-2 text-muted">
          <ShoppingCart size={32} aria-hidden />
        </span>
        <h2 className="text-lg font-bold">سلتك فارغة</h2>
        <p className="max-w-sm text-sm text-muted">لم تُضف أي منتج بعد. تصفّح الأقسام واختر ما يناسبك.</p>
        <LinkButton href="/products">ابدأ التسوق</LinkButton>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_360px]">
      <ul className="flex flex-col gap-3">
        {items.map(({ product, quantity, variant, variants, variantId, variantMissing, chooseColor, availableStock, quantityOffer }) => {
          const over = variantMissing || chooseColor || quantity > availableStock;
          const image = variant?.image_path ?? product.image;
          return (
            <li key={`${product.id}:${variantId ?? "none"}`} className="flex gap-3 rounded-2xl border border-border bg-surface p-3 sm:gap-4 sm:p-4">
              <Link href={`/product/${product.slug}`} className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-surface-2 sm:size-28">
                {image && <Image src={imageUrl(image)!} alt="" fill sizes="112px" className="object-cover" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/product/${product.slug}`} className="line-clamp-2 text-sm font-semibold hover:text-primary-strong">
                    {product.name}
                  </Link>
                  <button type="button" onClick={() => remove(product.id, variantId)} aria-label={`حذف ${product.name}`} className="shrink-0 rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger">
                    <Trash2 size={18} aria-hidden />
                  </button>
                </div>
                <div className="num text-sm">
                  <span className="font-bold">{money.sale(product.sale_price, product.price_usd, product.discount_percent)}</span>
                  {product.sale_price < product.price && <span className="ms-2 text-xs text-muted line-through">{money.list(product.price, product.price_usd)}</span>}
                </div>
                {(variant?.color_name || (product.has_variants && variantId === null)) && (
                  <p className="text-xs font-semibold text-muted">
                    {variant?.color_name ? `اللون: ${variant.color_name}` : "اللون غير محدد"}
                  </p>
                )}
                {chooseColor && (
                  <div className="grid gap-2">
                    <p className="text-xs font-semibold">اختر لوناً لهذه القطعة، ثم كرر الاختيار للقطع المتبقية.</p>
                    {variants.length ? (
                      <div className="flex flex-wrap gap-2" role="group" aria-label={`ألوان ${product.name}`}>
                        {variants.map((option) => {
                          const inCart = lines.find((line) => line.productId === product.id && line.variantId === option.id)?.quantity ?? 0;
                          const unavailable = option.stock <= inCart;
                          const colorImage = imageUrl(option.image_path);
                          return (
                            <button
                              key={option.id}
                              type="button"
                              disabled={unavailable}
                              onClick={() => selectVariant(product.id, option.id)}
                              aria-label={`اختيار اللون ${option.color_name}${unavailable ? "، غير متاح" : ""}`}
                              title={unavailable ? `${option.color_name} — غير متاح` : option.color_name}
                              className="flex w-[4.5rem] flex-col items-center gap-1 rounded-xl border border-border bg-surface p-1.5 text-center text-[11px] font-semibold transition hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <span className="relative size-14 overflow-hidden rounded-lg bg-surface-2">
                                {colorImage ? (
                                  <Image src={colorImage} alt="" fill sizes="56px" className="object-contain" />
                                ) : (
                                  <span className="absolute inset-0" style={{ backgroundColor: option.color_hex }} />
                                )}
                              </span>
                              <span className="w-full truncate">{option.color_name}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-danger">لا توجد ألوان متاحة للاختيار حالياً.</p>
                    )}
                  </div>
                )}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center rounded-xl border border-border">
                    <button type="button" aria-label="إنقاص" disabled={quantity <= 1} onClick={() => setQuantity(product.id, quantity - 1, variantId)} className="flex size-9 items-center justify-center disabled:opacity-40">
                      <Minus size={15} aria-hidden />
                    </button>
                    <span className="num w-8 text-center text-sm font-bold">{quantity}</span>
                    <button type="button" aria-label="زيادة" disabled={quantity >= availableStock} onClick={() => setQuantity(product.id, quantity + 1, variantId)} className="flex size-9 items-center justify-center disabled:opacity-40">
                      <Plus size={15} aria-hidden />
                    </button>
                  </div>
                  <span className="num font-bold">{money.format(money.currency === "USD" ? quantityOffer?.totalUsd ?? 0 : quantityOffer?.totalLyd ?? 0)}</span>
                </div>
                {quantityOffer && quantityOffer.bundleCount > 0 && (
                  <p className="text-xs font-semibold text-success">
                    عرض الكمية: {quantityOffer.bundleCount} مجموعة · وفّرت {money.format(money.currency === "USD" ? quantityOffer.savingsUsd : quantityOffer.savingsLyd)}
                  </p>
                )}
                {over && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-danger">
                    <AlertTriangle size={14} aria-hidden />
                    {chooseColor || variantMissing
                      ? "اختر لون المنتج من القائمة لإكمال الطلب."
                      : availableStock === 0
                        ? "نفد هذا اللون، احذفه لإكمال الطلب"
                        : `المتوفر ${availableStock} فقط`}
                    {variantMissing && (
                      <Link href={`/product/${product.slug}`} className="underline">
                        صفحة المنتج
                      </Link>
                    )}
                    {!chooseColor && !variantMissing && availableStock > 0 && (
                      <button type="button" className="underline" onClick={() => setQuantity(product.id, availableStock, variantId)}>
                        تعديل
                      </button>
                    )}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-32">
        <h2 className="text-lg font-bold">ملخص السلة</h2>
        <dl className="num flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">المجموع قبل الخصم</dt>
            <dd>{money.format(subtotalDisplay)}</dd>
          </div>
          {discountDisplay > 0 && (
            <div className="flex justify-between text-success">
              <dt>خصم المنتجات</dt>
              <dd>- {money.format(discountDisplay)}</dd>
            </div>
          )}
          {quantityOfferSavingsDisplay > 0 && (
            <div className="flex justify-between text-success">
              <dt>خصم عرض الكمية</dt>
              <dd>- {money.format(quantityOfferSavingsDisplay)}</dd>
            </div>
          )}
          {comboSavingsDisplay > 0 && (
            <div className="flex flex-col gap-1 text-success">
              {appliedCombos.map((combo) => (
                <div key={combo.offerId} className="flex justify-between gap-2">
                  <dt className="truncate">كومبو {combo.name}{combo.sets > 1 ? ` × ${combo.sets}` : ""}</dt>
                  <dd className="shrink-0">- {money.format(combo.savings)}</dd>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
            <dt>المجموع</dt>
            <dd>{money.format(saleDisplayWithCombos)}</dd>
          </div>
        </dl>
        <p className="text-xs leading-5 text-muted">كود الخصم في الخطوة التالية. {deliveryNote}</p>
        {stockIssues.length > 0 ? (
          <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">عدّل الكميات المظللة بالأحمر لإكمال الطلب.</p>
        ) : (
          <LinkButton href="/checkout" size="lg">
            إتمام الطلب
          </LinkButton>
        )}
        <Link href="/products" className="text-center text-sm font-semibold text-primary-strong hover:underline">
          متابعة التسوق
        </Link>
      </aside>
    </div>
  );
}
