import type { MetadataRoute } from "next";
import { query } from "@/lib/db";
import { site } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories] = site.storefrontPaused
    ? [[], []]
    : await Promise.all([
        query<{ slug: string; updated_at: string }>(`SELECT slug, updated_at FROM public.products WHERE is_active = true`),
        query<{ slug: string }>(`SELECT slug FROM public.categories WHERE is_active = true`),
      ]);
  const url = (path: string) => `${site.url}${path}`;
  const alt = (path: string) => ({ languages: { ar: url(path) } });

  return [
    { url: url("/"), changeFrequency: "daily", priority: 1, alternates: alt("/") },
    { url: url("/products"), changeFrequency: "daily", priority: 0.9, alternates: alt("/products") },
    { url: url("/offers"), changeFrequency: "daily", priority: 0.8, alternates: alt("/offers") },
    ...["/about", "/contact", "/shipping", "/return-policy", "/track"].map((p) => ({
      url: url(p),
      priority: 0.3,
      alternates: alt(p),
    })),
    ...categories.map((c) => ({
      url: url(`/category/${c.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.8,
      alternates: alt(`/category/${c.slug}`),
    })),
    ...products.map((p) => ({
      url: url(`/product/${p.slug}`),
      lastModified: p.updated_at,
      priority: 0.7,
      alternates: alt(`/product/${p.slug}`),
    })),
  ];
}
