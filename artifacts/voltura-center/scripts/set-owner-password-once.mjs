import { createClient } from "@supabase/supabase-js";

const password = process.env.SUPABASE_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!password) throw new Error("Owner password secret is unavailable to this workflow.");
if (!url || !serviceKey) throw new Error("Supabase server configuration is unavailable to this workflow.");

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const { data: users, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
if (listError) throw listError;
const owner = users.users.find((user) => user.email?.toLowerCase() === "admin@volturacenter.ly");
if (!owner) throw new Error("Owner account was not found.");

const { data: profile, error: profileError } = await supabase
  .from("profiles")
  .select("role, is_owner")
  .eq("id", owner.id)
  .maybeSingle();
if (profileError) throw profileError;
if (profile?.role !== "admin" || profile.is_owner !== true) {
  throw new Error("The account is not marked as the owner.");
}

const { error: updateError } = await supabase.auth.admin.updateUserById(owner.id, { password });
if (updateError) throw updateError;
console.log("Owner password updated from Replit Secrets. No password email was sent.");
