"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Category } from "@/lib/queries";
import { CategoryIcon } from "@/components/store/category-icon";
import { imageUrl } from "@/lib/images";

export function CategoryGrid({ categories }: { categories: Category[] }) {
  const [itemsPerPage, setItemsPerPage] = useState(3);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const pageCount = Math.max(1, Math.ceil(categories.length / itemsPerPage));
  const activePage = page % pageCount;
  const pages = Array.from({ length: pageCount }, (_, i) => categories.slice(i * itemsPerPage, (i + 1) * itemsPerPage));

  useEffect(() => {
    const updateItemsPerPage = () => {
      setItemsPerPage(window.matchMedia("(min-width: 1024px)").matches ? 6 : window.matchMedia("(min-width: 640px)").matches ? 4 : 3);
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

  if (!categories.length) return null;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="أقسام المتجر"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX;
        touchStartX.current = null;
        if (startX === null || endX === undefined || Math.abs(endX - startX) < 40) return;
        goToPage(activePage + (endX < startX ? 1 : -1));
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
              className="grid w-full shrink-0 grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6"
            >
              {items.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/category/${c.slug}`}
                    className="group flex h-full flex-col items-center gap-2.5 rounded-2xl border border-border bg-surface px-2 py-4 text-center transition hover:-translate-y-0.5 hover:border-primary-strong/50 hover:shadow-card"
                  >
                    {c.image_path ? (
                      <span className="relative size-12 overflow-hidden rounded-2xl bg-surface-2 sm:size-14">
                        <Image src={imageUrl(c.image_path)!} alt="" fill sizes="56px" className="object-cover transition group-hover:scale-105" />
                      </span>
                    ) : (
                      <span className="flex size-12 items-center justify-center rounded-2xl bg-ink text-primary transition group-hover:bg-ink-2 sm:size-14">
                        <CategoryIcon name={c.icon} size={24} strokeWidth={1.7} />
                      </span>
                    )}
                    <span className="text-xs font-semibold leading-tight text-foreground sm:text-sm">{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      {pageCount > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3" dir="rtl">
          <button
            type="button"
            aria-label="الأقسام السابقة"
            onClick={() => goToPage(activePage - 1)}
            className="flex size-8 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:border-primary-strong hover:text-foreground"
          >
            <ChevronRight size={16} aria-hidden />
          </button>
          <div className="flex items-center gap-1.5">
            {pages.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`مجموعة الأقسام ${i + 1}`}
                aria-current={i === activePage}
                onClick={() => goToPage(i)}
                className={`h-1.5 rounded-full transition-all ${i === activePage ? "w-6 bg-primary-strong" : "w-1.5 bg-border hover:bg-muted"}`}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label="الأقسام التالية"
            onClick={() => goToPage(activePage + 1)}
            className="flex size-8 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:border-primary-strong hover:text-foreground"
          >
            <ChevronLeft size={16} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
