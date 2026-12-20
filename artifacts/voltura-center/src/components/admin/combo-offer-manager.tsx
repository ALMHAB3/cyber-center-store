"use client";

import { useActionState, useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Tag, Trash2 } from "lucide-react";
import { deactivateComboOffer, saveComboOffer, type ComboActionState } from "@/app/actions/combos";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { formatUsd, lydFromUsd, usdAfterDiscount } from "@/lib/currency";

export type ComboAdminProduct = {
  id: number;
  name: string;
  price: number;
  sale_price: number;
  price_usd: number;
  discount_percent: number;
  cost_usd: number | null;
  unassigned_stock: number;
  variants: { id: number; color_name: string; stock: number }[];
};

export type ComboAdminOffer = {
  id: number;
  name: string;
  description: string | null;
  price_lyd: number;
  price_usd: number;
  is_active: boolean;
  items: { productId: number; variantId: number | null; quantity: number; productName?: string; variantName?: string | null }[];
};

type DraftItem = { rowId: number; productId: number; variantId: number | null; quantity: number };
const inputClass = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";

function ComboEditor({
  products,
  offer,
  rate,
  onSaved,
}: {
  products: ComboAdminProduct[];
  offer: ComboAdminOffer | null;
  rate: number;
  onSaved: () => void;
}) {
  const [state, formAction, pending] = useActionState<ComboActionState, FormData>(
    saveComboOffer,
    { ok: false, message: "" },
  );
  const [items, setItems] = useState<DraftItem[]>(() =>
    (offer?.items ?? []).map((item, index) => ({ ...item, rowId: index + 1 })),
  );
  const [priceUsd, setPriceUsd] = useState(String(offer?.price_usd ?? ""));
  const nextRowId = Math.max(0, ...items.map((item) => item.rowId)) + 1;
  const selectedProducts = items.map((item) => ({
    item,
    product: products.find((candidate) => candidate.id === item.productId),
  }));
  const totalPieces = items.reduce((total, item) => total + item.quantity, 0);
  const totalRegularUsd = selectedProducts.reduce((total, { item, product }) =>
    total + (product ? usdAfterDiscount(product.price_usd, product.discount_percent) * item.quantity : 0), 0);
  const totalCostUsd = selectedProducts.reduce((total, { item, product }) =>
    total + (product?.cost_usd != null ? product.cost_usd * item.quantity : 0), 0);
  const allCostsKnown = selectedProducts.every(({ product }) => product?.cost_usd != null);
  const parsedPriceUsd = Number(priceUsd);
  const hasValidPrice = Number.isFinite(parsedPriceUsd) && parsedPriceUsd > 0;
  const savingUsd = hasValidPrice ? totalRegularUsd - parsedPriceUsd : 0;
  const profitUsd = hasValidPrice ? parsedPriceUsd - totalCostUsd : 0;

  useEffect(() => {
    if (state.ok) onSaved();
  }, [state, onSaved]);

  function changeProduct(rowId: number, productId: number) {
    const product = products.find((candidate) => candidate.id === productId);
    const defaultVariant = product && product.unassigned_stock <= 0 ? product.variants[0]?.id ?? null : null;
    setItems((current) => current.map((item) =>
      item.rowId === rowId ? { ...item, productId, variantId: defaultVariant } : item,
    ));
  }

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="id" value={offer?.id ?? ""} />
      <input type="hidden" name="items" value={JSON.stringify(items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })))} />

      <label className="grid gap-1.5 text-sm font-semibold">
        اسم العرض
        <input name="name" required minLength={2} maxLength={100} defaultValue={offer?.name ?? ""} className={inputClass} placeholder="مثال: كومبو المكتب" />
      </label>

      <label className="grid gap-1.5 text-sm font-semibold">
        وصف العرض
        <textarea name="description" maxLength={500} defaultValue={offer?.description ?? ""} className={`${inputClass} min-h-20 py-2`} placeholder="اختياري" />
      </label>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-bold">المنتجات داخل الكومبو</legend>
        {items.map((item) => {
          const product = products.find((candidate) => candidate.id === item.productId);
          const hasUnassignedStock = (product?.unassigned_stock ?? 0) > 0;
          return (
            <div key={item.rowId} className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface-2/50 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_90px_40px]">
              <label className="grid gap-1 text-xs font-semibold text-muted">
                المنتج
                <select
                  value={item.productId}
                  onChange={(event) => changeProduct(item.rowId, Number(event.target.value))}
                  className={inputClass}
                >
                  <option value={0}>اختر منتجاً</option>
                  {products.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-muted">
                اللون أو المخزون
                <select
                  value={item.variantId ?? ""}
                  onChange={(event) => setItems((current) => current.map((row) =>
                    row.rowId === item.rowId ? { ...row, variantId: event.target.value ? Number(event.target.value) : null } : row,
                  ))}
                  className={inputClass}
                  disabled={!product?.variants.length}
                >
                  {hasUnassignedStock && <option value="">المخزون العام</option>}
                  {product?.variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>{variant.color_name} — متوفر {variant.stock}</option>
                  ))}
                  {!product && <option value="">اختر المنتج أولاً</option>}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-muted">
                الكمية
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={item.quantity}
                  onChange={(event) => setItems((current) => current.map((row) =>
                    row.rowId === item.rowId ? { ...row, quantity: Math.max(1, Math.min(99, Number(event.target.value) || 1)) } : row,
                  ))}
                  className={inputClass}
                />
              </label>
              <button
                type="button"
                aria-label="حذف المنتج من الكومبو"
                disabled={items.length <= 2}
                onClick={() => setItems((current) => current.filter((row) => row.rowId !== item.rowId))}
                className="mt-5 flex size-10 items-center justify-center rounded-xl text-danger hover:bg-danger/10 disabled:opacity-30 sm:mt-0 sm:self-end"
              >
                <Trash2 size={17} aria-hidden />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          disabled={items.length >= 10}
          onClick={() => {
            const firstProduct = products[0];
            setItems((current) => [...current, {
              rowId: nextRowId,
              productId: firstProduct?.id ?? 0,
              variantId: firstProduct && firstProduct.unassigned_stock <= 0 ? firstProduct.variants[0]?.id ?? null : null,
              quantity: 1,
            }]);
          }}
          className="flex items-center gap-2 justify-self-start rounded-lg px-2 py-1 text-sm font-semibold text-primary-strong hover:bg-primary/10 disabled:opacity-40"
        >
          <Plus size={16} aria-hidden />
          إضافة منتج
        </button>
      </fieldset>

      <input type="hidden" name="priceUsd" value={priceUsd} />
      <div className="grid gap-3 rounded-2xl border border-border bg-surface-2/60 p-4 sm:grid-cols-2">
        <div className="rounded-xl bg-surface p-3">
          <p className="text-xs font-semibold text-muted">إجمالي القطع</p>
          <p className="num mt-1 text-lg font-extrabold">{totalPieces} قطعة</p>
        </div>
        <div className="rounded-xl bg-surface p-3">
          <p className="text-xs font-semibold text-muted">مجموع أسعار المنتجات بالدولار</p>
          <p className="num mt-1 text-lg font-extrabold">{formatUsd(totalRegularUsd)}</p>
        </div>

        <label className="grid gap-1.5 text-sm font-semibold">
          سعر الكومبو بالدولار
          <input
            type="number"
            min={0.01}
            step={0.01}
            required
            value={priceUsd}
            onChange={(event) => setPriceUsd(event.target.value)}
            className={inputClass}
          />
        </label>
        <div className="rounded-xl bg-surface p-3">
          <p className="text-xs font-semibold text-muted">سعر الكومبو بالدينار بسعر الصرف الحالي</p>
          <p className="num mt-1 text-lg font-extrabold">
            {hasValidPrice && rate > 0 ? `${lydFromUsd(parsedPriceUsd, rate).toLocaleString("ar-LY")} د.ل` : "—"}
          </p>
        </div>
        <div className="rounded-xl bg-surface p-3">
          <p className="text-xs font-semibold text-muted">التوفير مقارنة بأسعار المنتجات</p>
          <p className={`num mt-1 text-lg font-extrabold ${savingUsd > 0 ? "text-success" : savingUsd < 0 ? "text-danger" : ""}`}>
            {hasValidPrice ? formatUsd(savingUsd) : "—"}
          </p>
        </div>
        <div className="rounded-xl bg-surface p-3">
          <p className="text-xs font-semibold text-muted">الربح بعد خصم تكلفة الشراء</p>
          <p className={`num mt-1 text-lg font-extrabold ${profitUsd < 0 ? "text-danger" : "text-success"}`}>
            {!hasValidPrice ? "—" : allCostsKnown ? formatUsd(profitUsd) : "غير محسوب"}
          </p>
          {!allCostsKnown && <p className="mt-1 text-xs text-muted">أدخل تكلفة الشراء لبعض المنتجات لاحتساب الربح.</p>}
        </div>
      </div>
      {rate <= 0 && <FormMessage tone="danger">سعر الصرف غير مضبوط؛ لا يمكن حساب سعر الكومبو بالدينار.</FormMessage>}

      <label className="flex items-center gap-2 text-sm font-semibold">
        <input name="isActive" type="checkbox" defaultChecked={offer?.is_active ?? true} className="size-4 accent-primary" />
        العرض ظاهر ومفعّل في المتجر
      </label>

      {state.message && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" disabled={pending || products.length < 2 || rate <= 0} className="justify-self-start">
        <Save size={16} aria-hidden />
        {pending ? "جارٍ الحفظ…" : offer ? "حفظ التعديلات" : "إنشاء عرض الكومبو"}
      </Button>
      {products.length < 2 && <p className="text-xs text-danger">أضف منتجين نشطين على الأقل قبل إنشاء عرض.</p>}
    </form>
  );
}

export function ComboOfferManager({
  products,
  offers,
  rate,
  permissions,
}: {
  products: ComboAdminProduct[];
  offers: ComboAdminOffer[];
  rate: number;
  permissions: { create: boolean; edit: boolean; deactivate: boolean };
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ComboAdminOffer | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [deactivatePending, startDeactivate] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const editorKey = editing?.id ?? "new";

  const refresh = useCallback(() => {
    router.refresh();
    setShowEditor(false);
    setEditing(null);
  }, [router]);

  function deactivate(offer: ComboAdminOffer) {
    if (!window.confirm(`هل تريد إيقاف عرض «${offer.name}»؟`)) return;
    setMessage(null);
    startDeactivate(async () => {
      const result = await deactivateComboOffer(offer.id);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.85fr)]">
      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="font-bold">عروض الكومبو</h2>
          {permissions.create && (
            <Button type="button" size="sm" onClick={() => { setEditing(null); setShowEditor(true); }}>
              <Plus size={16} aria-hidden /> عرض جديد
            </Button>
          )}
        </div>
        {message && <div className="px-4 pt-3"><FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage></div>}
        {offers.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">لا توجد عروض كومبو بعد.</p>
        ) : (
          <ul className="divide-y divide-border">
            {offers.map((offer) => (
              <li key={offer.id} className="flex flex-wrap items-center gap-3 px-4 py-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-strong"><Tag size={18} aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{offer.name} {!offer.is_active && <span className="text-xs font-normal text-muted">موقوف</span>}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">
                    {offer.items.map((item) => `${item.quantity} × ${item.productName}${item.variantName ? ` (${item.variantName})` : ""}`).join("، ")}
                  </p>
                  {(() => {
                    const totals = offer.items.reduce((result, item) => {
                      const product = products.find((candidate) => candidate.id === item.productId);
                      if (!product) return { ...result, costsKnown: false };
                      return {
                        sale: result.sale + usdAfterDiscount(product.price_usd, product.discount_percent) * item.quantity,
                        cost: result.cost + (product.cost_usd ?? 0) * item.quantity,
                        costsKnown: result.costsKnown && product.cost_usd != null,
                      };
                    }, { sale: 0, cost: 0, costsKnown: true });
                    return (
                      <>
                        <p className="num mt-1 text-sm font-semibold">
                          {offer.price_lyd.toLocaleString("ar-LY")} د.ل <span className="mx-1 text-muted">·</span> {formatUsd(offer.price_usd)}
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          المجموع {formatUsd(totals.sale)}
                          {" · "}التوفير {formatUsd(totals.sale - offer.price_usd)}
                          {" · "}الربح {totals.costsKnown ? formatUsd(offer.price_usd - totals.cost) : "غير محسوب"}
                        </p>
                      </>
                    );
                  })()}
                </div>
                {permissions.edit && (
                  <Button type="button" variant="outline" size="sm" onClick={() => { setEditing(offer); setShowEditor(true); }}>
                    تعديل
                  </Button>
                )}
                {offer.is_active && permissions.deactivate && (
                  <Button type="button" variant="ghost" size="sm" disabled={deactivatePending} onClick={() => deactivate(offer)}>
                    إيقاف
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {showEditor && (
        <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-bold">{editing ? "تعديل عرض الكومبو" : "إنشاء عرض كومبو"}</h2>
            <button type="button" onClick={() => setShowEditor(false)} className="text-sm text-muted hover:text-foreground">إغلاق</button>
          </div>
          <ComboEditor key={editorKey} products={products} offer={editing} rate={rate} onSaved={refresh} />
        </section>
      )}
    </div>
  );
}
