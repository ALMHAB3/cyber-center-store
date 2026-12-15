import { AdminPageHeader, Panel } from "@/components/admin/ui";
import { InviteProductAdminForm } from "@/components/admin/invite-product-admin-form";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "إدارة المديرين" };

export default async function AdminsPage() {
  await requireAdmin();
  return (
    <div>
      <AdminPageHeader
        title="إدارة المديرين"
        description="أرسل دعوة لمدير محدود الصلاحيات؛ لا تنشئ له كلمة مرور يدوياً."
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
    </div>
  );
}
