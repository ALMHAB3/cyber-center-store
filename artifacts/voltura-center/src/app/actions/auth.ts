"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { getCurrentUser } from "@/lib/auth";
import { getInitialAdminPath } from "@/lib/admin-permissions";
import { clearFailures, clientAddress, isRateLimited, recordFailure } from "@/lib/rate-limit";
import { emailSchema, loginSchema, newPasswordSchema } from "@/lib/validation";
import { site } from "@/lib/site";

type Result = { ok: boolean; message?: string };
const INVALID_LOGIN_MESSAGE = "بيانات الدخول غير صحيحة.";
const RATE_LIMITED_LOGIN_MESSAGE = "محاولات دخول كثيرة. انتظر 15 دقيقة ثم أعد المحاولة.";

// Links in emails always use the configured site address, never the request's Host header.
const origin = () => site.url;

export async function adminSignIn(input: unknown): Promise<Result> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const accountKey = `account:${parsed.data.identifier.toLowerCase()}`;
  const address = await clientAddress();
  const rateKeys = [
    { key: accountKey, limit: 8 },
    ...(address ? [{ key: `ip:${address}`, limit: 20 }] : []),
  ];
  if (await isRateLimited("admin_login", rateKeys)) {
    return { ok: false, message: RATE_LIMITED_LOGIN_MESSAGE };
  }

  let authEmail = parsed.data.identifier;
  if (!authEmail.includes("@")) {
    const service = createServiceRoleClient();
    const { data: account, error: lookupError } = await service
      .from("profiles")
      .select("id")
      .eq("username", authEmail.toLowerCase())
      .eq("role", "admin")
      .maybeSingle();
    if (lookupError) {
      console.error("[admin-sign-in] Username lookup failed", { code: lookupError.code });
      return { ok: false, message: "تعذّر التحقق من بيانات الدخول. أعد المحاولة." };
    }
    if (!account) {
      await recordFailure("admin_login", rateKeys.map((rateKey) => rateKey.key));
      return { ok: false, message: INVALID_LOGIN_MESSAGE };
    }

    const { data: authAccount, error: authLookupError } = await service.auth.admin.getUserById(account.id);
    if (authLookupError || !authAccount.user.email) {
      console.error("[admin-sign-in] Username account is missing its auth email", { code: authLookupError?.code });
      await recordFailure("admin_login", rateKeys.map((rateKey) => rateKey.key));
      return { ok: false, message: INVALID_LOGIN_MESSAGE };
    }
    authEmail = authAccount.user.email;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: authEmail,
    password: parsed.data.password,
  });
  if (error) {
    await recordFailure("admin_login", rateKeys.map((rateKey) => rateKey.key));
    return { ok: false, message: INVALID_LOGIN_MESSAGE };
  }
  await clearFailures("admin_login", [accountKey]);
  const service = createServiceRoleClient();
  let { data: profile, error: profileError } = await service
    .from("profiles")
    .select("role,is_owner,username,admin_permissions")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError?.code === "42703" || profileError?.code === "PGRST204") {
    const legacy = await service
      .from("profiles")
      .select("role,is_owner,username")
      .eq("id", data.user.id)
      .maybeSingle();
    profile = legacy.data ? { ...legacy.data, admin_permissions: null } : null;
    profileError = legacy.error;
  }
  if (profileError) {
    await supabase.auth.signOut();
    console.error("[admin-sign-in] Could not verify profile role", { code: profileError.code });
    return { ok: false, message: "تعذّر التحقق من صلاحية المدير. أعد المحاولة بعد قليل." };
  }
  if (profile?.role !== "admin") {
    await supabase.auth.signOut();
    revalidatePath("/", "layout");
    return { ok: false, message: INVALID_LOGIN_MESSAGE };
  }
  if (parsed.data.identifier.includes("@") && !profile.is_owner && profile.username) {
    await supabase.auth.signOut();
    revalidatePath("/", "layout");
    return { ok: false, message: INVALID_LOGIN_MESSAGE };
  }
  const initialPath = getInitialAdminPath(profile.is_owner, profile.admin_permissions);
  if (!initialPath) {
    await supabase.auth.signOut();
    revalidatePath("/", "layout");
    return { ok: false, message: "لم تُمنح لهذا الحساب صلاحية مشاهدة أي قسم. تواصل مع المالك." };
  }
  revalidatePath("/", "layout");
  redirect(initialPath);
}

export async function sendPasswordReset(input: unknown): Promise<Result> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin()}/auth/callback?next=/admin/reset-password`,
  });
  // Same answer whether or not the email exists.
  return { ok: true, message: "إذا كان البريد مسجّلاً لدينا فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة." };
}

export async function updatePassword(input: unknown): Promise<Result> {
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const current = await getCurrentUser();
  if (!current?.isAdmin) return { ok: false, message: "هذا الإجراء متاح لحساب المدير فقط." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, message: "انتهت صلاحية الرابط. اطلب رابطاً جديداً." };
  redirect("/admin?password=updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
