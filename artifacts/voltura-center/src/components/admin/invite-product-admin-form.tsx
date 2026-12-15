"use client";

import { useActionState } from "react";
import { inviteProductAdmin } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function InviteProductAdminForm() {
  const [state, formAction, pending] = useActionState(inviteProductAdmin, null);

  return (
    <form action={formAction} className="grid max-w-xl gap-4">
      <Field
        label="بريد المدير"
        htmlFor="email"
        hint="سيتلقى رابط دعوة لإنشاء كلمة مروره. لن يستطيع تعديل المنتجات أو رؤية بيانات مالية."
      >
        <Input id="email" name="email" type="email" required autoComplete="email" dir="ltr" />
      </Field>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "جارٍ إرسال الدعوة…" : "إرسال دعوة المدير"}
        </Button>
      </div>
      {state && <FormMessage tone={state.ok ? "success" : "danger"}>{state.message}</FormMessage>}
    </form>
  );
}
