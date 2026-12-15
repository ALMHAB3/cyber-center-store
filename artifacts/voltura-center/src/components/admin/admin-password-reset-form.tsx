"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { updatePassword } from "@/app/actions/auth";
import { newPasswordSchema } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function AdminPasswordResetForm() {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => {
        setMessage(null);
        start(async () => {
          const result = await updatePassword(values);
          if (result) setMessage(result.message ?? "تعذّر تغيير كلمة المرور.");
        });
      })}
      className="flex flex-col gap-4"
    >
      <Field label="كلمة المرور الجديدة" htmlFor="new-password" error={formState.errors.password?.message}>
        <Input id="new-password" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("password")} />
      </Field>
      <Field label="تأكيد كلمة المرور" htmlFor="new-confirm" error={formState.errors.confirm?.message}>
        <Input id="new-confirm" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("confirm")} />
      </Field>
      {message && <FormMessage>{message}</FormMessage>}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}
      </Button>
    </form>
  );
}
