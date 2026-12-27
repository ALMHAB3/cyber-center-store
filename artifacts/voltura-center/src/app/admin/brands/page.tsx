import Image from "next/image";
import { getAdminDataClient, requireAdminPermission } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { AdminPageHeader, Panel } from "@/components/admin/ui";
import { BrandLogoVectorizer } from "@/components/admin/brand-logo-vectorizer";
import { EntityForm } from "@/components/admin/entity-form";
import { EntityImageInput } from "@/components/admin/entity-image-input";
import { CheckField, EditDetails, TextField } from "@/components/admin/fields";
import { DeleteButton } from "@/components/admin/delete-button";
import { deleteRow, saveBrand } from "@/app/actions/admin";
import { isSafeBrandLogoDisplayPath } from "@/lib/brand-logo-vector";
import { imageUrl } from "@/lib/images";

export const metadata = { title: "الماركات" };

type Brand = { id: number; name: string; slug: string; logo_path: string | null; sort_order: number; is_active: boolean };

function BrandFields({ b }: { b?: Brand }) {
  const p = b ? `b${b.id}` : "bnew";
  return (
    <>
      {b && <input type="hidden" name="id" value={b.id} />}
      <TextField prefix={p} name="name" label="اسم الماركة" defaultValue={b?.name} ltr />
      <TextField prefix={p} name="slug" label="الرابط" defaultValue={b?.slug} ltr />
      <EntityImageInput name="logoPath" label="صورة أو شعار الماركة" folder="brands" defaultValue={b?.logo_path} hint="تظهر بجانب اسم الماركة. بعد حفظ الصورة، راجع معاينة SVG واعتمدها من بطاقة الماركة." />
      <TextField prefix={p} name="sortOrder" label="الترتيب" type="number" defaultValue={b?.sort_order ?? 0} />
      <CheckField name="isActive" label="ظاهرة" defaultChecked={b?.is_active ?? true} />
    </>
  );
}

export default async function BrandsPage() {
  const current = await requireAdminPermission("brands", "view");
  const supabase = await getAdminDataClient("brands");
  const { data } = await supabase.from("brands").select("*").order("sort_order");
  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader title="الماركات" />
      {hasAdminPermission(current.profile?.admin_permissions, "brands", "create") && <Panel title="ماركة جديدة">
        <div className="p-4">
          <EntityForm action={saveBrand} submitLabel="إضافة" resetOnSuccess>
            <BrandFields />
          </EntityForm>
        </div>
      </Panel>}
      <Panel>
        <ul className="divide-y divide-border">
          {(data ?? []).map((b) => (
            <li key={b.id} className="px-4 py-3">
              <div className="flex items-center gap-3">
                {b.logo_path && isSafeBrandLogoDisplayPath(b.logo_path) ? (
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-border bg-surface">
                    <Image src={imageUrl(b.logo_path)!} alt="" fill sizes="48px" unoptimized className="object-contain p-1" />
                  </span>
                ) : null}
                <span className="flex-1 font-semibold">
                  {b.name} {!b.is_active && <span className="text-xs text-danger">مخفية</span>}
                </span>
                {hasAdminPermission(current.profile?.admin_permissions, "brands", "delete") && <DeleteButton onDelete={deleteRow.bind(null, "brands", b.id)} />}
              </div>
              {hasAdminPermission(current.profile?.admin_permissions, "brands", "edit") && <EditDetails>
                <EntityForm action={saveBrand}>
                  <BrandFields b={b} />
                </EntityForm>
              </EditDetails>}
              {current.isOwner && b.logo_path && (
                <BrandLogoVectorizer brandId={b.id} brandName={b.name} logoPath={b.logo_path} />
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
