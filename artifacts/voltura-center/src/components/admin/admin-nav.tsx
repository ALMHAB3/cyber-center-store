"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Coins, FileBadge, Settings, FolderTree, Image as ImageIcon, LayoutDashboard, MapPinned, Package, Receipt, Store, Tag, Ticket, Truck, Users } from "lucide-react";
import { cn } from "@/lib/cn";

const ownerLinks = [
  { href: "/admin", label: "الرئيسية", icon: LayoutDashboard },
  { href: "/admin/orders", label: "الطلبات", icon: Receipt },
  { href: "/admin/warranties", label: "فواتير الضمان", icon: FileBadge },
  { href: "/admin/products", label: "المنتجات", icon: Package },
  { href: "/admin/daily-sales", label: "المبيعات اليومية", icon: BarChart3 },
  { href: "/admin/reports", label: "التقارير", icon: BarChart3 },
  { href: "/admin/accounting/purchases", label: "الشحنات", icon: Truck },
  { href: "/admin/treasury", label: "الخزينة", icon: Coins },
  { href: "/admin/categories", label: "الأقسام", icon: FolderTree },
  { href: "/admin/brands", label: "الماركات", icon: Tag },
  { href: "/admin/banners", label: "البانرات", icon: ImageIcon },
  { href: "/admin/coupons", label: "الكوبونات", icon: Ticket },
  { href: "/admin/cities", label: "المدن والتوصيل", icon: MapPinned },
  { href: "/admin/settings", label: "سعر الصرف", icon: Settings },
  { href: "/admin/admins", label: "إدارة المديرين", icon: Users },
];

const productManagerLinks = [
  { href: "/admin/products", label: "المنتجات", icon: Package },
  { href: "/admin/daily-sales", label: "المبيعات اليومية", icon: BarChart3 },
];

export function AdminNav({ isOwner }: { isOwner: boolean }) {
  const pathname = usePathname();
  const links = isOwner ? ownerLinks : productManagerLinks;
  return (
    <nav aria-label="لوحة التحكم" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col">
      {links.map(({ href, label, icon: Icon }) => {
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
