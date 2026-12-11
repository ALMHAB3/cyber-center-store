import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { query, queryOne, type UserRole } from "./db";

export const SESSION_COOKIE = "voltura_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export async function createSession(userId: string) {
  const sessionId = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await query(
    `INSERT INTO public.sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`,
    [sessionId, userId, expiresAt.toISOString()],
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return sessionId;
}

export async function clearSession() {
  const store = await cookies();
  const sessionId = store.get(SESSION_COOKIE)?.value;
  if (sessionId) {
    await query(`DELETE FROM public.sessions WHERE id = $1`, [sessionId]);
  }
  store.delete(SESSION_COOKIE);
}

export type CurrentUser = {
  user: { id: string; email: string };
  profile: { id: string; full_name: string | null; phone: string | null; role: UserRole };
  isAdmin: boolean;
};

/** Current user and profile, verified against PostgreSQL sessions. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const sessionId = store.get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;

  const row = await queryOne<{
    user_id: string;
    email: string;
    full_name: string | null;
    phone: string | null;
    role: UserRole;
  }>(
    `SELECT u.id AS user_id, u.email, p.full_name, p.phone, p.role
     FROM public.sessions s
     JOIN public.users u ON u.id = s.user_id
     JOIN public.profiles p ON p.id = u.id
     WHERE s.id = $1 AND s.expires_at > now()`,
    [sessionId],
  );
  if (!row) return null;

  return {
    user: { id: row.user_id, email: row.email },
    profile: {
      id: row.user_id,
      full_name: row.full_name,
      phone: row.phone,
      role: row.role,
    },
    isAdmin: row.role === "admin",
  };
});

export async function requireUser(next = "/account") {
  const current = await getCurrentUser();
  if (!current) redirect(`/account/login?next=${encodeURIComponent(next)}`);
  return current;
}

/** Use at the top of every admin page and admin server action. Non-admins get a 404. */
export async function requireAdmin() {
  const current = await getCurrentUser();
  if (!current) redirect("/account/login?next=/admin");
  if (!current.isAdmin) notFound();
  return current;
}
