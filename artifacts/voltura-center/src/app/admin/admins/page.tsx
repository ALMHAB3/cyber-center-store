import { AdminPageHeader, Panel } from "@/components/admin/ui";
import {
  AdminManagerCard,
  CreateProductAdminForm,
  ResetUsernameProductAdminPasswordForm,
} from "@/components/admin/invite-product-admin-form";
import { requireAdmin } from "@/lib/auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export const metadata = { title: "إدارة المديرين" };

export default async function AdminsPage() {
  await requireAdmin();
  const service = createServiceRoleClient();
  const { data: managers, error } = await service
    .from("profiles")
    .select("id,full_name,username,admin_permissions")
    .eq("role", "admin")
    .eq("is_owner", false)
    .order("full_name", { ascending: true });
  if (error) throw new Error("تعذّر تحميل قائمة المديرين.");

  return (
    <div>
      <AdminPageHeader
        title="إدارة المديرين"
        description="أنشئ الحسابات باسم مستخدم، وحدد لكل مدير الأقسام والإجراءات المتاحة له."
      />
      <Panel title="إضافة مدير">
        <div className="p-4">
          <CreateProductAdminForm />
        </div>
      </Panel>
      <Panel title={`المديرون الحاليون (${managers.length})`} className="mt-5">
        <div className="grid gap-4 p-4">
          {managers.length ? managers.map((manager) => (
            <AdminManagerCard key={manager.id} manager={manager} />
          )) : <p className="text-sm text-muted">لا توجد حسابات مديرين إضافية حالياً.</p>}
        </div>
      </Panel>
      <Panel title="تغيير كلمة مرور مدير باسم مستخدم" className="mt-5">
        <div className="p-4">
          <ResetUsernameProductAdminPasswordForm />
        </div>
      </Panel>
    </div>
  );
}
