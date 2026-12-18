import Link from "next/link";
import { ExternalSaleForm } from "@/components/admin/treasury/external-sale-form";
import { AdminPageHeader, Panel } from "@/components/admin/ui";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";

export const metadata = { title: "تسجيل بيع خارجي" };

const todayInTripoli = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tripoli" }).format(new Date());

type AccountOption = { id: string; name: string; currency: "LYD" | "USD" };

export default async function NewExternalSalePage() {
  await requireAdminPermission("treasury", "create");
  const supabase = await getAdminDataClient("treasury", "create");
  const [{ data: productRows, error: productsError }, { data: accountData, error: accountsError }] = await Promise.all([
    supabase
      .from("products")
      .select("id,name,sku,stock,price,price_usd,discount_percent,warranty_months")
      .eq("is_active", true)
      .gt("stock", 0)
      .order("name"),
    supabase.rpc("admin_treasury_account_balances"),
  ]);

  const productIds = (productRows ?? []).map((product) => product.id);
  const { data: variantRows, error: variantsError } = productIds.length
    ? await supabase
        .from("product_variants")
        .select("id,product_id,color_name,sku,stock")
        .in("product_id", productIds)
        .eq("is_active", true)
        .order("id")
    : { data: [], error: null };

  const accounts = (Array.isArray(accountData) ? accountData : []) as unknown as AccountOption[];
  const products = (productRows ?? [])
    .map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      stock: product.stock,
      priceLyd: product.price,
      priceUsd: Number(product.price_usd),
      discountPercent: product.discount_percent,
      warrantyMonths: product.warranty_months,
      variants: (variantRows ?? [])
        .filter((variant) => variant.product_id === product.id)
        .map((variant) => ({
          id: variant.id,
          colorName: variant.color_name,
          sku: variant.sku,
          stock: variant.stock,
        })),
    }))
    .filter((product) => product.variants.length ? product.variants.some((variant) => variant.stock > 0) : product.stock > 0);
  const loadError = productsError ?? accountsError ?? variantsError;

  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeader
        title="تسجيل بيع خارجي"
        description="للمبيعات التي تمت عبر صفحة تواصل اجتماعي أو حضورياً، خارج طلبات المتجر."
        actions={
          <Link href="/admin/treasury" className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold hover:bg-surface-2">
            العودة إلى الخزينة
          </Link>
        }
      />
      {loadError ? (
        <Panel title="تعذر تحميل بيانات البيع">
          <p className="p-4 text-sm text-danger" role="alert">{loadError.message}</p>
          <p className="px-4 pb-4 text-xs leading-5 text-muted">تحقق من تطبيق تحديث قاعدة البيانات وحاول مجدداً.</p>
        </Panel>
      ) : (
        <Panel title="بيانات العملية">
          <div className="p-4">
            <ExternalSaleForm
              products={products}
              accounts={accounts}
              defaultDate={todayInTripoli()}
              idempotencyKey={crypto.randomUUID()}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}
