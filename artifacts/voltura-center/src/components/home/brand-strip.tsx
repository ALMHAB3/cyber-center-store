import Image from "next/image";
import Link from "next/link";
import type { Brand } from "@/lib/queries";
import { isSafeBrandLogoDisplayPath } from "@/lib/brand-logo-vector";
import { imageUrl } from "@/lib/images";

export function BrandStrip({ brands }: { brands: Brand[] }) {
  return (
    <ul className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-8">
      {brands.map((b) => (
        <li key={b.id} className="shrink-0">
          <Link
            href={`/products?brand=${b.slug}`}
            className="flex h-20 min-w-28 flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-surface px-4 text-sm font-bold tracking-wide text-foreground/80 transition hover:border-primary-strong/50 hover:text-primary-strong"
          >
            {b.logo_path && isSafeBrandLogoDisplayPath(b.logo_path) && (
              <span className="relative h-10 w-full">
                <Image src={imageUrl(b.logo_path)!} alt="" fill sizes="128px" unoptimized className="object-contain" />
              </span>
            )}
            <span>{b.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
