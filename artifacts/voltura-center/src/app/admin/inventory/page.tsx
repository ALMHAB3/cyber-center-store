import Link from "next/link";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { Pagination } from "@/components/listing/pagination";

const PAGE_SIZE = 40;

const sourceOptions = [
  ["opening", "رصيد افتتاحي"],
  ["purchase", "استلام فاتورة شراء"],
  ["stock_adjustment", "تعديل مخزون"],
  ["external_sale", "بيع خارجي"],
  ["web_order", "طلب من المتجر"],
  ["order_rejected", "إرجاع طلب مرفوض"],
  ["order_return", "طلب لم يتم تسليمه"],
] as const;

const sourceLabels = Object.fromEntries(sourceOptions) as Record<string, string>;

function scalar(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function dateParam(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function isUuid(value: string | null): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

function shortReference(value: string) {
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

export default async function InventoryMovementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPermission("products", "view");
  const params = await searchParams;
  const productValue = scalar(params.product);
  const productId = productValue && /^\d+$/.test(productValue) ? Number(productValue) : null;
  const selectedSource = scalar(params.source);
  const from = dateParam(scalar(params.from));
  const to = dateParam(scalar(params.to));
  const page = Math.max(1, Number(scalar(params.page)) || 1);
  const supabase = await getAdminDataClient("products", "view");

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("id,name,sku")
    .order("name")
    .limit(2000);
  if (productsError) throw new Error("تعذّر تحميل قائمة المنتجات.");

  let query = supabase
    .from("inventory_movements")
    .select(
      "id,product_id,effective_on,created_at,quantity_delta,source_type,source_ref,unit_cost_lyd,actor_id,product:products!inventory_movements_product_id_fkey(name,sku,stock),actor:profiles!inventory_movements_actor_id_fkey(full_name,username)",
      { count: "exact" },
    )
    .order("effective_on", { ascending: false })
    .order("id", { ascending: false });

  if (productId && Number.isSafeInteger(productId)) query = query.eq("product_id", productId);
  if (sourceOptions.some(([value]) => value === selectedSource)) query = query.eq("source_type", selectedSource!);
  if (from) query = query.gte("effective_on", from);
  if (to) query = query.lte("effective_on", to);

  const { data: movements, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("تعذّر تحميل سجل حركة المخزون.");

  const ordersById = new Map<string, string>();
  const purchasesById = new Map<string, string>();
  const salesById = new Map<string, string>();
  const orderIds = [...new Set((movements ?? [])
    .filter((movement) => ["web_order", "order_rejected", "order_return"].includes(movement.source_type) && isUuid(movement.source_ref))
    .map((movement) => movement.source_ref!))];
  const purchaseIds = [...new Set((movements ?? [])
    .filter((movement) => movement.source_type === "purchase" && isUuid(movement.source_ref))
    .map((movement) => movement.source_ref!))];
  const saleIds = [...new Set((movements ?? [])
    .filter((movement) => movement.source_type === "external_sale" && isUuid(movement.source_ref))
    .map((movement) => movement.source_ref!))];

  const [orders, receipts, sales] = await Promise.all([
    orderIds.length ? supabase.from("orders").select("id,order_number").in("id", orderIds) : Promise.resolve({ data: [], error: null }),
    purchaseIds.length ? supabase.from("inventory_receipts").select("id,invoice_ref").in("id", purchaseIds) : Promise.resolve({ data: [], error: null }),
    saleIds.length ? supabase.from("manual_sales").select("id,source,source_name").in("id", saleIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (orders.error || receipts.error || sales.error) throw new Error("تعذّر تحميل مراجع حركات المخزون.");
  for (const order of orders.data ?? []) {
    for (const type of ["web_order", "order_rejected", "order_return"]) {
      ordersById.set(`${type}:${order.id}`, `طلب ${order.order_number}`);
    }
  }
  for (const receipt of receipts.data ?? []) {
    purchasesById.set(`purchase:${receipt.id}`, receipt.invoice_ref ? `فاتورة ${receipt.invoice_ref}` : `فاتورة شحن ${shortReference(receipt.id)}`);
  }
  for (const sale of sales.data ?? []) {
    const source = sale.source === "social_page" ? "بيع عبر صفحة" : "بيع حضوري";
    salesById.set(`external_sale:${sale.id}`, sale.source_name ? `${source} · ${sale.source_name}` : source);
  }

  return (
    <div>
      <AdminPageHeader
        title="حركة المخزون"
        description="سجل الوارد والمنصرف لكل منتج، مع سبب الحركة والمرجع المرتبط بها."
      />
      <Panel className="mb-4">
        <form action="/admin/inventory" className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 text-sm">
            المنتج
            <select name="product" defaultValue={productId?.toString() ?? ""} className="h-10 rounded-xl border border-border bg-surface px-3">
              <option value="">كل المنتجات</option>
              {(products ?? []).map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}{product.sku ? ` · ${product.sku}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            سبب الحركة
            <select name="source" defaultValue={sourceOptions.some(([value]) => value === selectedSource) ? selectedSource : ""} className="h-10 rounded-xl border border-border bg-surface px-3">
              <option value="">كل الأسباب</option>
              {sourceOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            من تاريخ
            <input name="from" type="date" defaultValue={from ?? ""} className="h-10 rounded-xl border border-border bg-surface px-3" />
          </label>
          <label className="grid gap-1 text-sm">
            إلى تاريخ
            <input name="to" type="date" defaultValue={to ?? ""} className="h-10 rounded-xl border border-border bg-surface px-3" />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">تطبيق</button>
            <Link href="/admin/inventory" className="flex h-10 items-center rounded-xl border border-border px-4 text-sm">مسح</Link>
          </div>
        </form>
      </Panel>

      <Panel title={`الحركات (${count ?? 0})`}>
        <Table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>المنتج</th>
              <th>سبب الحركة والمرجع</th>
              <th>الكمية</th>
              <th>المتوفر الآن</th>
              <th>المسؤول</th>
            </tr>
          </thead>
          <tbody>
            {(movements ?? []).map((movement) => (
              <tr key={movement.id}>
                <td>
                  <span className="num block" dir="ltr">{movement.effective_on}</span>
                  <span className="block text-xs text-muted">{formatDateTime(movement.created_at)}</span>
                </td>
                <td>
                  <Link href={`/admin/products/${movement.product_id}`} className="font-semibold hover:text-primary-strong">
                    {movement.product?.name ?? `منتج #${movement.product_id}`}
                  </Link>
                  {movement.product?.sku && <span className="num block text-xs text-muted">{movement.product.sku}</span>}
                </td>
                <td>
                  <span>{sourceLabels[movement.source_type] ?? movement.source_type}</span>
                  {movement.source_ref && (
                    <span className="block text-xs text-muted" title={movement.source_ref}>
                      {ordersById.get(`${movement.source_type}:${movement.source_ref}`)
                        ?? purchasesById.get(`${movement.source_type}:${movement.source_ref}`)
                        ?? salesById.get(`${movement.source_type}:${movement.source_ref}`)
                        ?? `مرجع: ${shortReference(movement.source_ref)}`}
                    </span>
                  )}
                </td>
                <td className={`num font-bold ${movement.quantity_delta > 0 ? "text-success" : "text-danger"}`} dir="ltr">
                  {movement.quantity_delta > 0 ? `+${movement.quantity_delta}` : movement.quantity_delta}
                </td>
                <td className="num">{movement.product?.stock ?? "—"}</td>
                <td className="text-xs">
                  {movement.actor?.full_name || movement.actor?.username || "النظام"}
                </td>
              </tr>
            ))}
            {!movements?.length && (
              <tr>
                <td colSpan={6} className="text-center text-muted">لا توجد حركات مطابقة لهذه الفلاتر.</td>
              </tr>
            )}
          </tbody>
        </Table>
      </Panel>
      <Pagination
        page={page}
        pages={Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE))}
        basePath="/admin/inventory"
        searchParams={params}
      />
    </div>
  );
}
