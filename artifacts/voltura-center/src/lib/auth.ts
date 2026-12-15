import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createServiceRoleClient } from "./supabase/service-role";

/** Current user and profile, verified with the Supabase Auth server. Cached per request. */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await createServiceRoleClient()
    .from("profiles")
    .select("id, full_name, phone, role, preferred_currency, is_owner")
    .eq("id", user.id)
    .maybeSingle();
  return {
    user,
    profile,
    isAdmin: profile?.role === "admin",
    isOwner: profile?.role === "admin" && profile.is_owner,
  };
});

/** Owner-only guard for full administrative pages and actions. */
export async function requireAdmin() {
  const current = await getCurrentUser();
  if (!current) redirect("/admin");
  if (!current.isOwner) notFound();
  return current;
}

/** Restricted admins may create products and read daily sales only. */
export async function requireProductManager() {
  const current = await getCurrentUser();
  if (!current) redirect("/admin");
  if (!current.isAdmin) notFound();
  return current;
}
