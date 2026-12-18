"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Brand } from "@/lib/queries";
import { isSafeBrandLogoDisplayPath } from "@/lib/brand-logo-vector";
import { imageUrl } from "@/lib/images";

export function BrandStrip({ brands }: { brands: Brand[] }) {
  const [itemsPerPage, setItemsPerPage] = useState(3);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const pageCount = Math.max(1, Math.ceil(brands.length / itemsPerPage));
  const activePage = page % pageCount;
  const pages = Array.from({ length: pageCount }, (_, index) =>
    brands.slice(index * itemsPerPage, (index + 1) * itemsPerPage),
  );

  useEffect(() => {
    const updateItemsPerPage = () => {
      setItemsPerPage(
        window.matchMedia("(min-width: 1024px)").matches
          ? 6
          : window.matchMedia("(min-width: 640px)").matches
            ? 4
            : 3,
      );
    };
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(motionQuery.matches);

    updateItemsPerPage();
    updateMotionPreference();
    window.addEventListener("resize", updateItemsPerPage);
    motionQuery.addEventListener("change", updateMotionPreference);
    return () => {
      window.removeEventListener("resize", updateItemsPerPage);
      motionQuery.removeEventListener("change", updateMotionPreference);
    };
  }, []);

  useEffect(() => {
    if (paused || reducedMotion || pageCount < 2) return;
    const timer = window.setInterval(() => setPage((current) => (current + 1) % pageCount), 6000);
    return () => window.clearInterval(timer);
  }, [pageCount, paused, reducedMotion]);

  function goToPage(nextPage: number) {
    setPage((nextPage + pageCount) % pageCount);
  }

  if (!brands.length) return null;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="العلامات التجارية"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      onTouchStart={(event) => {
        setPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX;
        touchStartX.current = null;
        if (startX !== null && endX !== undefined && Math.abs(endX - startX) >= 40) {
          goToPage(activePage + (endX < startX ? 1 : -1));
        }
        setPaused(false);
      }}
      onTouchCancel={() => {
        touchStartX.current = null;
        setPaused(false);
      }}
    >
      <div className="overflow-hidden" aria-live="off">
        <div
          className="flex transition-transform duration-700 ease-in-out"
          dir="ltr"
          style={{ transform: `translateX(-${activePage * 100}%)` }}
        >
          {pages.map((items, pageIndex) => (
            <ul
              key={pageIndex}
              dir="rtl"
              aria-label={`مجموعة ${pageIndex + 1} من ${pageCount}`}
              aria-hidden={pageIndex !== activePage}
              inert={pageIndex !== activePage}
              className="grid w-full shrink-0 grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6"
            >
              {items.map((brand) => (
                <li key={brand.id}>
                  <Link
                    href={`/products?brand=${brand.slug}`}
                    className="flex h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-surface px-3 text-sm font-bold tracking-wide text-foreground/80 transition hover:border-primary-strong/50 hover:text-primary-strong"
                  >
                    {brand.logo_path && isSafeBrandLogoDisplayPath(brand.logo_path) && (
                      <span className="relative h-10 w-full">
                        <Image src={imageUrl(brand.logo_path)!} alt="" fill sizes="128px" unoptimized className="object-contain" />
                      </span>
                    )}
                    <span>{brand.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      {pageCount > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3" dir="rtl">
          <div className="flex items-center gap-1.5">
            {pages.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`مجموعة العلامات التجارية ${index + 1}`}
                aria-current={index === activePage}
                onClick={() => goToPage(index)}
                className={`h-1.5 rounded-full transition-all ${index === activePage ? "w-6 bg-primary-strong" : "w-1.5 bg-border hover:bg-muted"}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
