import type { Metadata } from "next";
import Image from "next/image";
import { getCurrentUser } from "@/lib/auth";
import { signOut } from "@/app/actions/auth";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { AdminNav } from "@/components/admin/admin-nav";
import { Logo } from "@/components/store/logo";
import { site } from "@/lib/site";
import { ThemeToggle } from "@/components/store/theme-toggle";

export const metadata: Metadata = { title: { default: "لوحة التحكم", template: "%s | لوحة التحكم" }, robots: { index: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const current = await getCurrentUser();
  if (!current?.isAdmin) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-surface-2 px-4 py-10">
        <section className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-8">
          <div className="flex justify-center rounded-2xl bg-ink-gradient py-6">
            <Image src="/brand/logo-full.svg" alt={site.name} width={1524} height={869} priority className="h-20 w-auto" />
          </div>
          <h1 className="mt-8 text-2xl font-bold">دخول الإدارة</h1>
          <p className="mt-2 text-sm leading-6 text-muted">استخدم بيانات حساب المدير المسجّل للدخول.</p>
          <div className="mt-6">
            <AdminLoginForm />
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="min-w-0 bg-ink-gradient text-ink-foreground lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-3 px-4 py-4">
          <Logo compact />
          <ThemeToggle className="flex size-9 items-center justify-center rounded-lg hover:bg-white/10" />
        </div>
        <div className="px-3 pb-3 lg:pb-6">
          <AdminNav isOwner={current.isOwner} permissions={current.profile?.admin_permissions} />
        </div>
        <p className="hidden px-4 text-xs text-ink-muted lg:block">{current.profile?.full_name ?? "مدير المتجر"}</p>
        <form action={signOut} className="px-3 pb-4 pt-3">
          <button type="submit" className="w-full rounded-xl px-3 py-2 text-start text-sm text-ink-muted transition hover:bg-white/10 hover:text-ink-foreground">
            تسجيل الخروج
          </button>
        </form>
      </aside>
      <main className="min-w-0 px-4 py-6 lg:px-8">{children}</main>
    </div>
  );
}
