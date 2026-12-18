import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createServiceRoleClient } from "./supabase/service-role";
import {
  hasAdminPermission,
  type AdminPermissionAction,
  type AdminPermissionModule,
} from "./admin-permissions";

/** Current user and profile, verified with the Supabase Auth server. Cached per request. */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await createServiceRoleClient()
    .from("profiles")
    .select("id, full_name, phone, role, preferred_currency, is_owner, username, admin_permissions")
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
  return requireAdminPermission("products", "create");
}

/** Server-side permission guard for a specific admin area or action. */
export async function requireAdminPermission(
  module: AdminPermissionModule,
  action: AdminPermissionAction,
) {
  const current = await getCurrentUser();
  if (!current) redirect("/admin");
  if (!current.isAdmin) notFound();
  if (!current.isOwner && !hasAdminPermission(current.profile?.admin_permissions, module, action)) notFound();
  return current;
}

/** Read admin data with server credentials only after checking the requested permission. */
export async function getAdminDataClient(
  module: AdminPermissionModule,
  action: AdminPermissionAction = "view",
) {
  await requireAdminPermission(module, action);
  return createServiceRoleClient();
}

/** Run a mutation with server credentials after checking the manager's exact permission. */
export async function getAdminMutationClient(
  module: AdminPermissionModule,
  action: AdminPermissionAction,
) {
  const current = await requireAdminPermission(module, action);
  return {
    current,
    supabase: createServiceRoleClient(current.user.id),
  };
}
