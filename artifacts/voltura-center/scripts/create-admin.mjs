// Creates the owner, or promotes an existing account to owner.
// Usage: node --env-file=.env.local scripts/create-admin.mjs <email>
// Uses SUPABASE_SERVICE_ROLE_KEY, so run it only on your own machine or server.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const email = process.argv.slice(2).find((argument) => argument !== "--");
const password = process.env.SUPABASE_ADMIN_PASSWORD ?? randomBytes(48).toString("base64url");
if (!email) {
  console.error("Usage: node --env-file=.env.local scripts/create-admin.mjs <email>");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

async function findUser(target) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => u.email?.toLowerCase() === target.toLowerCase());
    if (found || data.users.length < 200) return found;
  }
}

let user = await findUser(email);
if (!user) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "مدير المتجر" },
  });
  if (error) throw error;
  user = data.user;
}

const { data: profile, error } = await supabase
  .from("profiles")
  .upsert({ id: user.id, role: "admin", is_owner: true }, { onConflict: "id" })
  .select("role, is_owner")
  .single();
if (error) throw error;
if (profile.role !== "admin" || !profile.is_owner) throw new Error("Owner role was not applied.");

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const redirectTo = new URL("/auth/callback?next=/admin/reset-password", siteUrl).toString();
const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
if (resetError) throw resetError;
console.log("Owner account is ready. A password-reset email was sent.");
