"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import {
  createUsernameProductAdmin,
  deleteUsernameProductAdmin,
  resetUsernameProductAdminPassword,
  updateAdminAccount,
} from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { AdminPermissionsEditor } from "@/components/admin/admin-permissions-editor";
import { DEFAULT_ADMIN_PERMISSIONS } from "@/lib/admin-permissions";
import type { Database } from "@/lib/supabase/database.types";
import { toast } from "@/components/ui/toaster";

type ManagerProfile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "full_name" | "username" | "admin_permissions"
>;

export function CreateProductAdminForm() {
  const [state, formAction, pending] = useActionState(createUsernameProductAdmin, null);
  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label="اسم الشخص" htmlFor="username-admin-name">
          <Input id="username-admin-name" name="name" required autoComplete="name" />
        </Field>
        <Field
          label="اسم المستخدم"
          htmlFor="username-admin-username"
          hint="3–32 حرفاً إنجليزياً صغيراً أو رقماً أو شرطة أو شرطة سفلية."
        >
          <Input id="username-admin-username" name="username" required minLength={3} maxLength={32} autoComplete="username" dir="ltr" />
        </Field>
        <Field label="كلمة المرور" htmlFor="username-admin-password" hint="8 أحرف على الأقل؛ لن يُرسل بريد لهذا الحساب.">
          <Input id="username-admin-password" name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" dir="ltr" />
        </Field>
      </div>
      <AdminPermissionsEditor value={DEFAULT_ADMIN_PERMISSIONS} idPrefix="new-manager" />
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "جارٍ إنشاء الحساب…" : "إنشاء مدير باسم مستخدم"}
      </Button>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
    </form>
  );
}

export function AdminManagerCard({ manager }: { manager: ManagerProfile }) {
  const [state, formAction, pending] = useActionState(updateAdminAccount, null);
  const [deletePending, startDelete] = useTransition();
  const router = useRouter();

  function deleteManager() {
    const accountName = manager.username || manager.full_name || "هذا المدير";
    const confirmed = window.confirm(
      `سيتم حذف حساب «${accountName}» نهائياً ومنعه من الدخول. قد تُحذف بيانات الحساب المرتبطة به، بينما تبقى السجلات المالية مع فصلها عن المدير. لا يمكن التراجع عن الحذف. هل تريد المتابعة؟`,
    );
    if (!confirmed) return;

    startDelete(async () => {
      const result = await deleteUsernameProductAdmin(manager.id);
      toast(result.message, result.ok ? "success" : "danger");
      if (result.ok) router.refresh();
    });
  }

  return (
    <form action={formAction} className="grid gap-4 rounded-2xl border border-border bg-surface p-4">
      <input type="hidden" name="id" value={manager.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="اسم الشخص" htmlFor={`manager-name-${manager.id}`}>
          <Input id={`manager-name-${manager.id}`} name="name" defaultValue={manager.full_name ?? ""} required autoComplete="name" />
        </Field>
        <Field label="اسم المستخدم" htmlFor={`manager-username-${manager.id}`} hint="3–32 حرفاً إنجليزياً صغيراً أو رقماً أو شرطة أو شرطة سفلية.">
          <Input
            id={`manager-username-${manager.id}`}
            name="username"
            defaultValue={manager.username ?? ""}
            required
            minLength={3}
            maxLength={32}
            autoComplete="username"
            dir="ltr"
          />
        </Field>
      </div>
      <AdminPermissionsEditor value={manager.admin_permissions} idPrefix={`manager-${manager.id}`} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending || deletePending}>
          {pending ? "جارٍ حفظ التعديلات…" : "حفظ بيانات المدير"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending || deletePending} onClick={deleteManager} className="text-danger hover:bg-danger/10">
          <Trash2 size={16} aria-hidden />
          {deletePending ? "جارٍ حذف الحساب…" : "حذف المدير"}
        </Button>
        {!manager.username && <span className="text-xs text-warning">عيّن اسم مستخدم لهذا الحساب قبل استخدام الدخول باسم المستخدم.</span>}
      </div>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
    </form>
  );
}

export function ResetUsernameProductAdminPasswordForm() {
  const [state, formAction, pending] = useActionState(resetUsernameProductAdminPassword, null);

  return (
    <form action={formAction} className="grid max-w-xl gap-4 sm:grid-cols-2">
      <Field label="اسم المستخدم" htmlFor="reset-admin-username">
        <Input id="reset-admin-username" name="username" required autoComplete="username" dir="ltr" />
      </Field>
      <Field label="كلمة المرور الجديدة" htmlFor="reset-admin-password" hint="8 أحرف على الأقل.">
        <Input id="reset-admin-password" name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" dir="ltr" />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "جارٍ التغيير…" : "تغيير كلمة المرور"}
        </Button>
      </div>
      {state && <div className="sm:col-span-2"><FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage></div>}
    </form>
  );
}
