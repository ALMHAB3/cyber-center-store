"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Loader2 } from "lucide-react";
import { emailSchema, loginSchema, newPasswordSchema, registerSchema } from "@/lib/validation";
import { sendPasswordReset, signIn, signUp, updatePassword } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

function useAction() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message?: string } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string } | undefined | void>) =>
    start(async () => {
      const r = await fn();
      if (r) setResult(r);
    });
  return { pending, result, run };
}

export function LoginForm({ next }: { next: string }) {
  const { pending, result, run } = useAction();
  const { register, handleSubmit, formState } = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  return (
    <form noValidate onSubmit={handleSubmit((v) => run(() => signIn(v, next)))} className="flex flex-col gap-4">
      <Field label="البريد الإلكتروني" htmlFor="email" error={formState.errors.email?.message}>
        <Input id="email" type="email" dir="ltr" autoComplete="email" className="text-end" {...register("email")} />
      </Field>
      <Field label="كلمة المرور" htmlFor="password" error={formState.errors.password?.message}>
        <Input id="password" type="password" dir="ltr" autoComplete="current-password" className="text-end" {...register("password")} />
      </Field>
      <Link href="/account/forgot-password" className="-mt-2 self-start text-sm font-semibold text-primary-strong hover:underline">
        نسيت كلمة المرور؟
      </Link>
      {result && !result.ok && <FormMessage>{result.message}</FormMessage>}
      <Button type="submit" size="lg" disabled={pending}>
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden />}
        تسجيل الدخول
      </Button>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const { pending, result, run } = useAction();
  const { register, handleSubmit, formState } = useForm<z.input<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const e = formState.errors;
  if (result?.ok) return <FormMessage tone="success">{result.message}</FormMessage>;
  return (
    <form noValidate onSubmit={handleSubmit((v) => run(() => signUp(v, next)))} className="flex flex-col gap-4">
      <Field label="الاسم الكامل" htmlFor="fullName" error={e.fullName?.message}>
        <Input id="fullName" autoComplete="name" {...register("fullName")} />
      </Field>
      <Field label="رقم الهاتف" htmlFor="reg-phone" error={e.phone?.message}>
        <Input id="reg-phone" type="tel" dir="ltr" placeholder="0912345678" className="num text-end" autoComplete="tel" {...register("phone")} />
      </Field>
      <Field label="البريد الإلكتروني" htmlFor="reg-email" error={e.email?.message}>
        <Input id="reg-email" type="email" dir="ltr" autoComplete="email" className="text-end" {...register("email")} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="كلمة المرور" htmlFor="reg-password" error={e.password?.message}>
          <Input id="reg-password" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("password")} />
        </Field>
        <Field label="تأكيد كلمة المرور" htmlFor="reg-confirm" error={e.confirm?.message}>
          <Input id="reg-confirm" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("confirm")} />
        </Field>
      </div>
      {result && !result.ok && <FormMessage>{result.message}</FormMessage>}
      <Button type="submit" size="lg" disabled={pending}>
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden />}
        إنشاء الحساب
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const { pending, result, run } = useAction();
  const { register, handleSubmit, formState } = useForm<z.input<typeof emailSchema>>({ resolver: zodResolver(emailSchema) });
  return (
    <form noValidate onSubmit={handleSubmit((v) => run(() => sendPasswordReset(v)))} className="flex flex-col gap-4">
      <Field label="البريد الإلكتروني" htmlFor="forgot-email" error={formState.errors.email?.message}>
        <Input id="forgot-email" type="email" dir="ltr" autoComplete="email" className="text-end" {...register("email")} />
      </Field>
      {result && <FormMessage tone={result.ok ? "success" : "danger"}>{result.message}</FormMessage>}
      <Button type="submit" size="lg" disabled={pending}>
        إرسال رابط إعادة التعيين
      </Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const { pending, result, run } = useAction();
  const { register, handleSubmit, formState } = useForm<z.input<typeof newPasswordSchema>>({ resolver: zodResolver(newPasswordSchema) });
  return (
    <form noValidate onSubmit={handleSubmit((v) => run(() => updatePassword(v)))} className="flex flex-col gap-4">
      <Field label="كلمة المرور الجديدة" htmlFor="new-password" error={formState.errors.password?.message}>
        <Input id="new-password" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("password")} />
      </Field>
      <Field label="تأكيد كلمة المرور" htmlFor="new-confirm" error={formState.errors.confirm?.message}>
        <Input id="new-confirm" type="password" dir="ltr" autoComplete="new-password" className="text-end" {...register("confirm")} />
      </Field>
      {result && !result.ok && <FormMessage>{result.message}</FormMessage>}
      <Button type="submit" size="lg" disabled={pending}>
        حفظ كلمة المرور
      </Button>
    </form>
  );
}
