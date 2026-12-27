import { AdminPasswordResetForm } from "@/components/admin/admin-password-reset-form";

export default function AdminResetPasswordPage() {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-8">
      <h1 className="text-2xl font-bold">تعيين كلمة مرور جديدة</h1>
      <p className="mt-2 text-sm text-muted">اكتب كلمة المرور الجديدة لحساب الإدارة.</p>
      <div className="mt-6">
        <AdminPasswordResetForm />
      </div>
    </section>
  );
}
