"use client";

import { useState, useTransition, type FormEvent } from "react";
import { adminSignIn, sendPasswordReset } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function AdminLoginForm() {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [identifier, setIdentifier] = useState("");
  const [resetEmail, setResetEmail] = useState("");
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

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await sendPasswordReset({ email: resetEmail });
      if (result) setMessage({ ok: result.ok, text: result.message ?? "تعذّر إرسال الرابط." });
    });
  };

  if (mode === "reset") {
    return (
      <form onSubmit={submitReset} className="flex flex-col gap-4">
        <Field label="البريد الإلكتروني" htmlFor="admin-reset-email">
          <Input
            id="admin-reset-email"
            type="email"
            dir="ltr"
            autoComplete="email"
            className="text-end"
            required
            value={resetEmail}
            onChange={(event) => setResetEmail(event.target.value)}
          />
        </Field>
        {message && <FormMessage tone={message.ok ? "success" : "danger"}>{message.text}</FormMessage>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "جارٍ الإرسال..." : "إرسال رابط استعادة كلمة المرور"}
        </Button>
        <button type="button" onClick={() => { setMode("login"); setMessage(null); }} className="text-sm font-semibold text-primary-strong hover:underline">
          العودة إلى تسجيل الدخول
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submitLogin} className="flex flex-col gap-4">
      <Field label="البريد الإلكتروني أو اسم المستخدم" htmlFor="admin-identifier">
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
      <button type="button" onClick={() => { setResetEmail(identifier.includes("@") ? identifier : ""); setMode("reset"); setMessage(null); }} className="self-start text-sm font-semibold text-primary-strong hover:underline">
        نسيت كلمة المرور؟
      </button>
      <p className="-mt-3 text-xs text-muted">حساب اسم المستخدم وكلمة مروره يستعيدها من المالك.</p>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "جارٍ التحقق..." : "تسجيل الدخول"}
      </Button>
    </form>
  );
}
