import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { canAccessAdminRoute } from "@/lib/admin-permissions";

/** Refreshes the Supabase session cookie and guards private areas. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Do not add code between createServerClient and getClaims(): it keeps the session fresh.
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims?.sub);

  const { pathname } = request.nextUrl;
  const removedCustomerArea =
    pathname === "/account" ||
    pathname.startsWith("/account/") ||
    pathname === "/wishlist" ||
    pathname.startsWith("/wishlist/");

  if (removedCustomerArea) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/admin/") && !isSignedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const adminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  if (adminArea && isSignedIn) {
    const userId = String(data?.claims?.sub ?? "");
    let { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, is_owner, admin_permissions")
      .eq("id", userId)
      .maybeSingle();

    if (profileError?.code === "42703" || profileError?.code === "PGRST204") {
      const legacyProfile = await supabase
        .from("profiles")
        .select("role, is_owner")
        .eq("id", userId)
        .maybeSingle();
      profile = legacyProfile.data ? { ...legacyProfile.data, admin_permissions: null } : null;
      profileError = legacyProfile.error;
    }

    if (profile?.role !== "admin") {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }

    if (!canAccessAdminRoute(profile.is_owner, profile.admin_permissions, pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/access-denied";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return response;
}
