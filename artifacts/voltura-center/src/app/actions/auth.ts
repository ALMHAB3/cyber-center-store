"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { query, queryOne, withTransaction } from "@/lib/db";
import { clearSession, createSession, getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { emailSchema, loginSchema, newPasswordSchema, registerSchema } from "@/lib/validation";

type Result = { ok: boolean; message?: string };

function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
}

export async function signIn(input: unknown, next?: string): Promise<Result> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const email = parsed.data.email.trim().toLowerCase();
  const user = await queryOne<{ id: string; password_hash: string }>(
    `SELECT id, password_hash FROM public.users WHERE lower(email) = $1 LIMIT 1`,
    [email],
  );
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return { ok: false, message: "البريد أو كلمة المرور غير صحيحة" };
  }

  await createSession(user.id);
  revalidatePath("/", "layout");
  redirect(safeNext(next));
}

export async function signUp(input: unknown, next?: string): Promise<Result> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { password, fullName, phone } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();

  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM public.users WHERE lower(email) = $1 LIMIT 1`,
    [email],
  );
  if (existing) {
    return { ok: false, message: "هذا البريد مسجّل مسبقاً، سجّل دخولك" };
  }

  const passwordHash = hashPassword(password);
  const userId = await withTransaction(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `INSERT INTO public.users (email, password_hash) VALUES ($1, $2) RETURNING id`,
      [email, passwordHash],
    );
    const id = userRes.rows[0].id;
    await client.query(
      `INSERT INTO public.profiles (id, full_name, phone, role) VALUES ($1, $2, $3, 'customer')`,
      [id, fullName, phone],
    );
    return id;
  });

  await createSession(userId);
  revalidatePath("/", "layout");
  redirect(safeNext(next));
}

export async function sendPasswordReset(input: unknown): Promise<Result> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  // Same answer whether or not the email exists.
  return { ok: true, message: "إذا كان البريد مسجّلاً لدينا يرجى التواصل مع الدعم أو تسجيل الدخول لتغيير كلمة المرور." };
}

export async function updatePassword(input: unknown): Promise<Result> {
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const current = await getCurrentUser();
  if (!current) return { ok: false, message: "سجّل دخولك أولاً لتغيير كلمة المرور." };

  const passwordHash = hashPassword(parsed.data.password);
  await query(`UPDATE public.users SET password_hash = $1 WHERE id = $2`, [passwordHash, current.user.id]);
  redirect("/account?password=updated");
}

export async function signOut() {
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/");
}
