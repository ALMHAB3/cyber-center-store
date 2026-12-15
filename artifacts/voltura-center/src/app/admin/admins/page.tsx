import { AdminPageHeader, Panel } from "@/components/admin/ui";
import { InviteProductAdminForm, ResetUsernameProductAdminPasswordForm } from "@/components/admin/invite-product-admin-form";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "إدارة المديرين" };

export default async function AdminsPage() {
  await requireAdmin();
  return (
    <div>
      <AdminPageHeader
        title="إدارة المديرين"
        description="أضف مديراً بدعوة بريدية أو باسم مستخدم وكلمة مرور تحددها."
      />
      <Panel title="إضافة مدير">
        <div className="p-4">
          <InviteProductAdminForm />
          <ul className="mt-5 list-disc space-y-1 pe-5 text-sm text-muted">
            <li>يستطيع إضافة منتجات جديدة وصورها وألوانها.</li>
            <li>يستطيع مشاهدة إجماليات المبيعات اليومية فقط.</li>
            <li>لا يستطيع تعديل أو حذف المنتجات أو الاطلاع على الطلبات والتكاليف والإعدادات.</li>
          </ul>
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
