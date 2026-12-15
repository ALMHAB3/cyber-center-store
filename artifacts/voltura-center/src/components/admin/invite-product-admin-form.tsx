"use client";

import { useActionState } from "react";
import { useState } from "react";
import {
  createUsernameProductAdmin,
  inviteProductAdmin,
  resetUsernameProductAdminPassword,
} from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function InviteProductAdminForm() {
  const [mode, setMode] = useState<"email" | "username">("email");
  const [emailState, emailAction, emailPending] = useActionState(inviteProductAdmin, null);
  const [usernameState, usernameAction, usernamePending] = useActionState(createUsernameProductAdmin, null);

  return (
    <div>
      <div role="tablist" aria-label="طريقة إضافة المدير" className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "email"}
          onClick={() => setMode("email")}
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${mode === "email" ? "bg-primary text-primary-foreground" : "bg-surface-2 text-foreground"}`}
        >
          بالاسم والبريد
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "username"}
          onClick={() => setMode("username")}
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${mode === "username" ? "bg-primary text-primary-foreground" : "bg-surface-2 text-foreground"}`}
        >
          باسم مستخدم وكلمة مرور
        </button>
      </div>

      {mode === "email" ? (
        <form action={emailAction} className="grid max-w-xl gap-4">
          <Field label="اسم الشخص" htmlFor="email-admin-name">
            <Input id="email-admin-name" name="name" required autoComplete="name" />
          </Field>
          <Field
            label="البريد الإلكتروني"
            htmlFor="email-admin-email"
            hint="سيتلقى رابط دعوة ليختار كلمة مروره بنفسه."
          >
            <Input id="email-admin-email" name="email" type="email" required autoComplete="email" dir="ltr" />
          </Field>
          <Button type="submit" disabled={emailPending}>
            {emailPending ? "جارٍ إرسال الدعوة…" : "إرسال دعوة بالبريد"}
          </Button>
          {emailState && <FormMessage tone={emailState.ok ? "success" : "danger"}>{emailState.message}</FormMessage>}
        </form>
      ) : (
        <form action={usernameAction} className="grid max-w-xl gap-4">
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
          <Button type="submit" disabled={usernamePending}>
            {usernamePending ? "جارٍ إنشاء الحساب…" : "إنشاء مدير باسم مستخدم"}
          </Button>
          {usernameState && <FormMessage tone={usernameState.ok ? "success" : "danger"}>{usernameState.message}</FormMessage>}
        </form>
      )}
    </div>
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
