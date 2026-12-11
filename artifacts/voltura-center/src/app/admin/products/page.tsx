import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { query, queryOne } from "@/lib/db";
import { formatPrice, normalizeSearch } from "@/lib/format";
import { imageUrl } from "@/lib/images";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { LinkButton } from "@/components/ui/button";
import { Pagination } from "@/components/listing/pagination";
import { DeleteButton } from "@/components/admin/delete-button";
import { deleteProduct } from "@/app/actions/admin";

export const metadata = { title: "المنتجات" };
const PAGE = 20;

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const conditions: string[] = [];
  const params: unknown[] = [];
  const push = (val: unknown) => {
    params.push(val);
    return `$${params.length}`;
  };
  const term = normalizeSearch(q).replace(/[%_,()]/g, " ").trim();
  if (term) conditions.push(`p.search_text ILIKE ${push(`%${term}%`)}`);
  if (sp.stock === "low") conditions.push(`p.stock <= 3`);
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRow = await queryOne<{ cnt: number }>(`SELECT COUNT(*)::bigint AS cnt FROM public.products p ${where}`, params);
  const count = countRow?.cnt ?? 0;

  const limitParam = push(PAGE);
  const offsetParam = push((page - 1) * PAGE);
  const products = await query<{
    id: number;
    name: string;
    slug: string;
    sku: string | null;
    price: number;
    sale_price: number;
    discount_percent: number;
    stock: number;
    is_active: boolean;
    is_featured: boolean;
    category_name: string | null;
    first_image: string | null;
  }>(
    `SELECT
       p.id, p.name, p.slug, p.sku, p.price, p.sale_price, p.discount_percent,
       p.stock, p.is_active, p.is_featured,
       c.name AS category_name,
       (SELECT pi.path FROM public.product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.id ASC LIMIT 1) AS first_image
     FROM public.products p
     LEFT JOIN public.categories c ON c.id = p.category_id
     ${where}
     ORDER BY p.created_at DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params,
  );

  return (
    <div>
      <AdminPageHeader
        title="المنتجات"
        description={`${count} منتج`}
        actions={
          <LinkButton href="/admin/products/new">
            <Plus size={16} aria-hidden /> منتج جديد
          </LinkButton>
        }
      />
      <form className="mb-4 flex flex-wrap gap-2" action="/admin/products">
        <label htmlFor="prod-q" className="sr-only">بحث</label>
        <input id="prod-q" name="q" defaultValue={q} placeholder="ابحث بالاسم أو SKU" className="h-10 w-72 rounded-xl border border-border bg-surface px-3 text-sm" />
        <Link href="/admin/products?stock=low" className="flex h-10 items-center rounded-xl bg-surface px-3 text-sm hover:bg-surface-2">
          المخزون المنخفض
        </Link>
      </form>
      <Panel>
        <Table>
          <thead>
            <tr>
              <th>المنتج</th>
              <th>القسم</th>
              <th>السعر</th>
              <th>المخزون</th>
              <th>الحالة</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3">
                    <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                      {p.first_image && <Image src={imageUrl(p.first_image)!} alt="" fill sizes="44px" className="object-cover" />}
                    </span>
                    <span>
                      <span className="line-clamp-1 font-semibold hover:text-primary-strong">{p.name}</span>
                      <span className="num block text-xs text-muted">{p.sku}</span>
                    </span>
                  </Link>
                </td>
                <td className="text-xs">{p.category_name}</td>
                <td className="num">
                  <span className="font-semibold">{formatPrice(p.sale_price)}</span>
                  {p.discount_percent > 0 && <span className="block text-xs text-muted line-through">{formatPrice(p.price)}</span>}
                </td>
                <td>
                  <span className={`num rounded-lg px-2 py-0.5 text-xs font-bold ${p.stock === 0 ? "bg-danger/15 text-danger" : p.stock <= 3 ? "bg-warning/15 text-warning" : "bg-success/15 text-success"}`}>
                    {p.stock}
                  </span>
                </td>
                <td className="text-xs">
                  {p.is_active ? "ظاهر" : <span className="text-muted">مخفي</span>}
                  {p.is_featured && <span className="ms-1 text-primary-strong">· مميز</span>}
                </td>
                <td>
                  <div className="flex gap-1">
                    <Link href={`/admin/products/${p.id}`} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary-strong hover:bg-surface-2">
                      تعديل
                    </Link>
                    <DeleteButton onDelete={deleteProduct.bind(null, p.id)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Panel>
      <Pagination page={page} pages={Math.max(1, Math.ceil(count / PAGE))} basePath="/admin/products" searchParams={sp} />
    </div>
  );
}
