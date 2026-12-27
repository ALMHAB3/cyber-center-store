"use client";

import { useState, useTransition, type FormEvent } from "react";
import { adminSignIn } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function AdminLoginForm() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const submitLogin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await adminSignIn({ identifier, password });
      if (result) setMessage({ ok: result.ok, text: result.message ?? "تعذّر تسجيل الدخول." });
    });
  };

  return (
    <form onSubmit={submitLogin} className="flex flex-col gap-4">
      <Field label="اسم المستخدم (البريد للمالك فقط)" htmlFor="admin-identifier">
        <Input
          id="admin-identifier"
          type="text"
          dir="ltr"
          autoComplete="username"
          className="text-end"
          required
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
        />
      </Field>
      <Field label="كلمة المرور" htmlFor="admin-password">
        <Input
          id="admin-password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          className="text-end"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      {message && <FormMessage>{message.text}</FormMessage>}
      <p className="-mt-3 text-xs text-muted">حساب اسم المستخدم وكلمة مروره يستعيدها من المالك.</p>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "جارٍ التحقق..." : "تسجيل الدخول"}
      </Button>
    </form>
  );
}
