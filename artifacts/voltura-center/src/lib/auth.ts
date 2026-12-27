import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createServiceRoleClient } from "./supabase/service-role";
import {
  getOwnerAdminPermissions,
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
  const service = createServiceRoleClient();
  const { data, error } = await service
    .from("profiles")
    .select("id, full_name, phone, role, preferred_currency, is_owner, username, admin_permissions")
    .eq("id", user.id)
    .maybeSingle();
  let profile = data;
  if (error?.code === "42703" || error?.code === "PGRST204") {
    const legacy = await service
      .from("profiles")
      .select("id, full_name, phone, role, preferred_currency, is_owner")
      .eq("id", user.id)
      .maybeSingle();
    profile = legacy.data
      ? { ...legacy.data, username: null, admin_permissions: null }
      : null;
  }
  const isOwner = profile?.role === "admin" && profile.is_owner;
  return {
    user,
    profile: profile && isOwner
      ? { ...profile, admin_permissions: getOwnerAdminPermissions() }
      : profile,
    isAdmin: profile?.role === "admin",
    isOwner,
  };
});

/** Owner-only guard for full administrative pages and actions. */
export async function requireAdmin() {
  const current = await getCurrentUser();
  if (!current) redirect("/admin");
  if (!current.isOwner) notFound();
  return current;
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
