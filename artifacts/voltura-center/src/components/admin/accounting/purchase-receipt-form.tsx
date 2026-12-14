"use client";

import { useActionState, useState } from "react";
import { receiveInventoryShipment, type ActionResult } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

type SupplierOption = { id: number; name: string };
type ProductOption = { id: number; name: string; sku: string | null; stock: number };
type ReceiptLine = { productId: string; quantity: string; unitCostLyd: string };

export function PurchaseReceiptForm({
  suppliers,
  products,
  today,
}: {
  suppliers: SupplierOption[];
  products: ProductOption[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(receiveInventoryShipment, null);
  const [lines, setLines] = useState<ReceiptLine[]>([
    { productId: products[0] ? String(products[0].id) : "", quantity: "1", unitCostLyd: "" },
  ]);

  function updateLine(index: number, key: keyof ReceiptLine, value: string) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [key]: value } : line)));
  }

  const itemsJson = JSON.stringify(lines.map((line) => ({
    product_id: line.productId ? Number(line.productId) : null,
    quantity: line.quantity ? Number(line.quantity) : null,
    unit_cost_lyd: line.unitCostLyd.trim() ? Number(line.unitCostLyd) : null,
  })));

  return (
    <form action={formAction} className="flex flex-col gap-4 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="المورد" htmlFor="receipt-supplier">
          <Select id="receipt-supplier" name="supplierId" required defaultValue={suppliers[0]?.id ?? ""}>
            <option value="">اختر المورد</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </Select>
        </Field>
        <Field label="تاريخ الاستلام" htmlFor="receipt-date">
          <Input id="receipt-date" name="receivedOn" type="date" required defaultValue={today} dir="ltr" />
        </Field>
        <Field label="رقم فاتورة المورد" htmlFor="receipt-invoice">
          <Input id="receipt-invoice" name="invoiceRef" maxLength={120} />
        </Field>
        <Field label="تكلفة الشحن بالدينار" htmlFor="receipt-shipping">
          <Input id="receipt-shipping" name="shippingCostLyd" type="number" min="0" step="1" defaultValue="0" dir="ltr" required />
        </Field>
        <Field label="الجمارك والتخليص بالدينار" htmlFor="receipt-customs">
          <Input id="receipt-customs" name="customsCostLyd" type="number" min="0" step="1" defaultValue="0" dir="ltr" required />
        </Field>
        <Field label="ملاحظات" htmlFor="receipt-notes">
          <Input id="receipt-notes" name="notes" maxLength={1000} />
        </Field>
      </div>

      <div className="rounded-xl border border-border">
        <div className="flex items-center justify-between gap-3 border-b border-border p-3">
          <h3 className="text-sm font-semibold">المنتجات والكميات</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!products.length || lines.length >= 100}
            onClick={() => setLines((current) => [...current, {
              productId: products[0] ? String(products[0].id) : "",
              quantity: "1",
              unitCostLyd: "",
            }])}
          >
            إضافة منتج
          </Button>
        </div>
        <div className="flex flex-col gap-3 p-3">
          {lines.map((line, index) => (
            <div key={index} className="grid gap-3 rounded-lg bg-background p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
              <Field label="المنتج" htmlFor={`receipt-product-${index}`}>
                <Select
                  id={`receipt-product-${index}`}
                  value={line.productId}
                  onChange={(event) => updateLine(index, "productId", event.target.value)}
                  required
                >
                  <option value="">اختر المنتج</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}{product.sku ? ` · ${product.sku}` : ""} · مخزون ${product.stock}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="الكمية" htmlFor={`receipt-quantity-${index}`}>
                <Input
                  id={`receipt-quantity-${index}`}
                  type="number"
                  min="1"
                  max="1000000"
                  step="1"
                  value={line.quantity}
                  onChange={(event) => updateLine(index, "quantity", event.target.value)}
                  required
                  dir="ltr"
                />
              </Field>
              <Field label="تكلفة القطعة بالدينار" htmlFor={`receipt-cost-${index}`}>
                <Input
                  id={`receipt-cost-${index}`}
                  type="number"
                  min="0"
                  step="1"
                  value={line.unitCostLyd}
                  onChange={(event) => updateLine(index, "unitCostLyd", event.target.value)}
                  required
                  dir="ltr"
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={lines.length === 1}
                aria-label={`حذف المنتج ${index + 1}`}
                onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                className="self-end"
              >
                حذف
              </Button>
            </div>
          ))}
        </div>
      </div>

      <input type="hidden" name="itemsJson" value={itemsJson} />
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
      <Button type="submit" disabled={pending || !suppliers.length || !products.length} className="self-start">
        {pending ? "جارِ تسجيل الشحنة…" : "تسجيل الشحنة وتحديث المخزون"}
      </Button>
      {!suppliers.length && <p className="text-sm text-warning">أضف مورداً أولاً لتسجيل الشحنات.</p>}
      {!products.length && <p className="text-sm text-warning">أضف منتجات إلى المتجر أولاً.</p>}
    </form>
  );
}
