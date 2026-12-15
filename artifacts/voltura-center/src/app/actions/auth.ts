"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, loginSchema, newPasswordSchema, registerSchema } from "@/lib/validation";
import { site } from "@/lib/site";
import { safeRedirect } from "@/lib/redirect";

type Result = { ok: boolean; message?: string };

const safeNext = (next: unknown) => safeRedirect(next, "/account");

// Links in emails always use the configured site address, never the request's Host header.
const origin = () => site.url;

export async function signIn(input: unknown, next?: string): Promise<Result> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      ok: false,
      message: error.code === "email_not_confirmed" ? "أكّد بريدك الإلكتروني أولاً من الرسالة التي أرسلناها" : "البريد أو كلمة المرور غير صحيحة",
    };
  }
  revalidatePath("/", "layout");
  redirect(safeNext(next));
}

export async function signUp(input: unknown, next?: string): Promise<Result> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { email, password, fullName, phone } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, phone },
      emailRedirectTo: `${origin()}/auth/callback?next=${encodeURIComponent(safeNext(next))}`,
    },
  });
  if (error) {
    return { ok: false, message: error.code === "user_already_exists" ? "هذا البريد مسجّل مسبقاً، سجّل دخولك" : "تعذّر إنشاء الحساب، حاول مرة أخرى" };
  }
  if (data.user && data.user.identities?.length === 0) {
    return { ok: false, message: "هذا البريد مسجّل مسبقاً، سجّل دخولك أو أعد إرسال رسالة التأكيد." };
  }
  const loginUrl = (status: string) =>
    `/account/login?${status}=1&next=${encodeURIComponent(safeNext(next))}`;
  if (data.session) {
    // A session means email confirmations are disabled in the connected Supabase project.
    // Sign out so the customer reaches the requested login screen without implying email was sent.
    await supabase.auth.signOut();
    revalidatePath("/", "layout");
    redirect(loginUrl("confirmation_disabled"));
  }
  redirect(loginUrl("registered"));
}

export async function sendPasswordReset(input: unknown): Promise<Result> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin()}/auth/callback?next=/account/reset-password`,
  });
  // Same answer whether or not the email exists.
  return { ok: true, message: "إذا كان البريد مسجّلاً لدينا فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة." };
}

export async function updatePassword(input: unknown): Promise<Result> {
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, message: "انتهت صلاحية الرابط. اطلب رابطاً جديداً." };
  redirect("/account?password=updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
