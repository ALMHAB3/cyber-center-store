import { AdminPageHeader, Panel } from "@/components/admin/ui";

export const metadata = { title: "لا توجد صلاحية" };

export default function AdminAccessDeniedPage() {
  return (
    <div>
      <AdminPageHeader title="لا توجد صلاحية" />
      <Panel>
        <div className="grid gap-3 p-5">
          <p className="text-sm leading-6 text-muted">
            لا يملك حسابك صلاحية الوصول إلى هذا القسم. اطلب من المالك تعديل صلاحيات حسابك.
          </p>
        </div>
      </Panel>
    </div>
  );
}
