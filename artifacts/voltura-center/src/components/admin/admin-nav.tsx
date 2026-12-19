"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ClipboardList, Coins, FileBadge, Settings, FolderTree, Image as ImageIcon, LayoutDashboard, MapPinned, Package, PackageOpen, Receipt, Store, Tag, Ticket, Truck, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { hasAdminPermission, type AdminPermissionModule } from "@/lib/admin-permissions";

const links: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  module: AdminPermissionModule | "admins";
}[] = [
  { href: "/admin", label: "الرئيسية", icon: LayoutDashboard, module: "dashboard" },
  { href: "/admin/orders", label: "الطلبات", icon: Receipt, module: "orders" },
  { href: "/admin/warranties", label: "فواتير الضمان", icon: FileBadge, module: "warranties" },
  { href: "/admin/products", label: "المنتجات", icon: Package, module: "products" },
  { href: "/admin/inventory", label: "حركة المخزون", icon: Package, module: "products" },
  { href: "/admin/daily-sales", label: "المبيعات اليومية", icon: BarChart3, module: "daily_sales" },
  { href: "/admin/reports", label: "التقارير", icon: BarChart3, module: "reports" },
  { href: "/admin/accounting/purchases", label: "الشحنات", icon: Truck, module: "shipments" },
  { href: "/admin/treasury", label: "الخزينة والمحاسبة", icon: Coins, module: "treasury" },
  { href: "/admin/categories", label: "الأقسام", icon: FolderTree, module: "categories" },
  { href: "/admin/brands", label: "العلامات التجارية", icon: Tag, module: "brands" },
  { href: "/admin/banners", label: "البانرات", icon: ImageIcon, module: "banners" },
  { href: "/admin/coupons", label: "الكوبونات", icon: Ticket, module: "coupons" },
  { href: "/admin/combos", label: "عروض الكومبو", icon: PackageOpen, module: "combos" },
  { href: "/admin/cities", label: "المدن والتوصيل", icon: MapPinned, module: "cities" },
  { href: "/admin/settings", label: "سعر الصرف", icon: Settings, module: "settings" },
  { href: "/admin/audit", label: "سجل التعديلات", icon: ClipboardList, module: "admins" },
  { href: "/admin/admins", label: "إدارة المديرين", icon: Users, module: "admins" },
];

export function AdminNav({ isOwner, permissions }: { isOwner: boolean; permissions: unknown }) {
  const pathname = usePathname();
  const visibleLinks = links.filter(({ module }) => {
    if (isOwner) return true;
    if (module === "admins") return false;
    return hasAdminPermission(permissions, module, "view");
  });
  return (
    <nav aria-label="لوحة التحكم" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col">
      {visibleLinks.map(({ href, label, icon: Icon }) => {
        const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-ink-muted hover:bg-white/10 hover:text-ink-foreground",
            )}
          >
            <Icon size={18} aria-hidden />
            {label}
          </Link>
        );
      })}
      <Link href="/" className="mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-ink-muted hover:bg-white/10 hover:text-ink-foreground lg:mt-6">
        <Store size={18} aria-hidden />
        عرض المتجر
      </Link>
    </nav>
  );
}
