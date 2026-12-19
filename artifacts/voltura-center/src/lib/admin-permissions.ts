export const ADMIN_PERMISSION_MODULES = [
  { key: "dashboard", label: "الرئيسية", actions: ["view"] },
  { key: "orders", label: "الطلبات", actions: ["view", "edit", "export"] },
  { key: "warranties", label: "فواتير الضمان", actions: ["view"] },
  { key: "products", label: "المنتجات", actions: ["view", "create", "edit", "delete", "export"] },
  { key: "daily_sales", label: "المبيعات اليومية", actions: ["view", "export"] },
  { key: "reports", label: "التقارير", actions: ["view", "edit", "export"] },
  { key: "shipments", label: "الشحنات والموردون", actions: ["view", "create", "edit", "export"] },
  { key: "treasury", label: "الخزينة والمبيعات الخارجية", actions: ["view", "create", "edit", "export"] },
  { key: "categories", label: "الأقسام", actions: ["view", "create", "edit", "delete"] },
  { key: "brands", label: "العلامات التجارية", actions: ["view", "create", "edit", "delete"] },
  { key: "banners", label: "البانرات", actions: ["view", "create", "edit", "delete"] },
  { key: "coupons", label: "الكوبونات", actions: ["view", "create", "edit", "delete"] },
  { key: "combos", label: "عروض الكومبو", actions: ["view", "create", "edit", "delete"] },
  { key: "cities", label: "المدن والتوصيل", actions: ["view", "create", "edit", "delete"] },
  { key: "settings", label: "إعدادات المتجر", actions: ["view", "edit"] },
] as const;

export type AdminPermissionModule = (typeof ADMIN_PERMISSION_MODULES)[number]["key"];
export type AdminPermissionAction = "view" | "create" | "edit" | "delete" | "export";
export type AdminPermissions = Partial<
  Record<AdminPermissionModule, Partial<Record<AdminPermissionAction, boolean>>>
>;
export type AdminRoutePermission = { module: AdminPermissionModule | "admins"; action: AdminPermissionAction } | null;

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  products: { view: true, create: true },
  daily_sales: { view: true },
};

export function getOwnerAdminPermissions(): AdminPermissions {
  return Object.fromEntries(
    ADMIN_PERMISSION_MODULES.map(({ key, actions }) => [
      key,
      Object.fromEntries(actions.map((action) => [action, true])),
    ]),
  ) as AdminPermissions;
}

export function normalizeAdminPermissions(value: unknown): AdminPermissions {
  if (value === null || value === undefined) return structuredClone(DEFAULT_ADMIN_PERMISSIONS);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const source = value as Record<string, unknown>;
  const permissions: AdminPermissions = {};
  for (const section of ADMIN_PERMISSION_MODULES) {
    const rawModule = source[section.key];
    if (!rawModule || typeof rawModule !== "object" || Array.isArray(rawModule)) continue;
    const rawActions = rawModule as Record<string, unknown>;
    const allowed: Partial<Record<AdminPermissionAction, boolean>> = {};
    for (const action of section.actions) {
      if (rawActions[action] === true) allowed[action] = true;
    }
    if (Object.keys(allowed).some((action) => action !== "view")) allowed.view = true;
    if (Object.keys(allowed).length) permissions[section.key] = allowed;
  }
  return permissions;
}

export function parseAdminPermissionFields(values: FormDataEntryValue[]): AdminPermissions {
  const allowed = new Set<string>();
  for (const section of ADMIN_PERMISSION_MODULES) {
    for (const action of section.actions) allowed.add(`${section.key}.${action}`);
  }

  const permissions: AdminPermissions = {};
  for (const value of values) {
    if (typeof value !== "string" || !allowed.has(value)) continue;
    const [moduleKey, action] = value.split(".") as [AdminPermissionModule, AdminPermissionAction];
    permissions[moduleKey] ??= {};
    permissions[moduleKey]![action] = true;
  }
  return normalizeAdminPermissions(permissions);
}

export function hasAdminPermission(
  value: unknown,
  module: AdminPermissionModule,
  action: AdminPermissionAction,
): boolean {
  const permissions = normalizeAdminPermissions(value);
  return permissions[module]?.[action] === true;
}

export function getInitialAdminPath(isOwner: boolean, value: unknown): string | null {
  if (isOwner) return "/admin";
  const routes: Partial<Record<AdminPermissionModule, string>> = {
    dashboard: "/admin",
    orders: "/admin/orders",
    warranties: "/admin/warranties",
    products: "/admin/products",
    daily_sales: "/admin/daily-sales",
    reports: "/admin/reports",
    shipments: "/admin/accounting/purchases",
    treasury: "/admin/treasury",
    categories: "/admin/categories",
    brands: "/admin/brands",
    banners: "/admin/banners",
    coupons: "/admin/coupons",
    combos: "/admin/combos",
    cities: "/admin/cities",
    settings: "/admin/settings",
  };
  const firstVisibleModule = ADMIN_PERMISSION_MODULES.find(({ key }) => hasAdminPermission(value, key, "view"));
  return firstVisibleModule ? routes[firstVisibleModule.key] ?? null : null;
}

export function getAdminRoutePermission(pathname: string): AdminRoutePermission {
  if (pathname === "/admin/reset-password" || pathname === "/admin/access-denied") return null;
  if (pathname === "/admin" || pathname === "/admin/") return { module: "dashboard", action: "view" };
  if (pathname === "/admin/admins" || pathname.startsWith("/admin/admins/")) return { module: "admins", action: "view" };
  if (pathname.startsWith("/admin/products/export")) return { module: "products", action: "export" };
  if (pathname === "/admin/products/new") return { module: "products", action: "create" };
  if (pathname === "/admin/products" || pathname.startsWith("/admin/products/")) return { module: "products", action: "view" };
  if (pathname === "/admin/inventory" || pathname.startsWith("/admin/inventory/")) return { module: "products", action: "view" };
  if (pathname.startsWith("/admin/daily-sales/export")) return { module: "daily_sales", action: "export" };
  if (pathname === "/admin/daily-sales") return { module: "daily_sales", action: "view" };
  if (pathname.startsWith("/admin/orders/export")) return { module: "orders", action: "export" };
  if (pathname === "/admin/orders" || pathname.startsWith("/admin/orders/")) return { module: "orders", action: "view" };
  if (pathname.startsWith("/admin/warranties")) return { module: "warranties", action: "view" };
  if (pathname.startsWith("/admin/reports/export")) return { module: "reports", action: "export" };
  if (pathname === "/admin/reports" || pathname.startsWith("/admin/reports/")) return { module: "reports", action: "view" };
  if (pathname.startsWith("/admin/accounting/purchases/export")) return { module: "shipments", action: "export" };
  if (pathname.startsWith("/admin/accounting/purchases/") && pathname.endsWith("/edit")) return { module: "shipments", action: "edit" };
  if (pathname === "/admin/accounting/purchases" || pathname.startsWith("/admin/accounting/purchases/")) return { module: "shipments", action: "view" };
  if (pathname === "/admin/treasury/external-sales/new") return { module: "treasury", action: "create" };
  if (pathname.startsWith("/admin/treasury/export")) return { module: "treasury", action: "export" };
  if (pathname === "/admin/treasury" || pathname.startsWith("/admin/treasury/")) return { module: "treasury", action: "view" };
  if (pathname === "/admin/accounting/zakat" || pathname.startsWith("/admin/accounting/zakat/") || pathname === "/admin/zakat") {
    return { module: "treasury", action: "view" };
  }
  if (pathname === "/admin/accounting" || pathname.startsWith("/admin/accounting/")) return { module: "treasury", action: "view" };
  if (pathname === "/admin/settings") return { module: "settings", action: "view" };
  if (pathname === "/admin/categories") return { module: "categories", action: "view" };
  if (pathname === "/admin/brands") return { module: "brands", action: "view" };
  if (pathname === "/admin/banners") return { module: "banners", action: "view" };
  if (pathname === "/admin/coupons") return { module: "coupons", action: "view" };
  if (pathname === "/admin/combos" || pathname.startsWith("/admin/combos/")) return { module: "combos", action: "view" };
  if (pathname === "/admin/cities") return { module: "cities", action: "view" };
  return { module: "admins", action: "view" };
}

export function canAccessAdminRoute(isOwner: boolean, permissions: unknown, pathname: string): boolean {
  if (isOwner) return true;
  const required = getAdminRoutePermission(pathname);
  if (!required) return true;
  if (required.module === "admins") return false;
  return hasAdminPermission(permissions, required.module, required.action);
}
