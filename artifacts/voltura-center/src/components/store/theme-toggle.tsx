"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";

const themes = [
  { value: "light", label: "فاتح", icon: Sun },
  { value: "dark", label: "داكن", icon: Moon },
  { value: "system", label: "حسب الجهاز", icon: Monitor },
] as const;

type Theme = (typeof themes)[number]["value"];

function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Ignore blocked storage.
  }
  return "system";
}

export function ThemeToggle({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(next: Theme) {
    const dark = next === "dark" || (next === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Ignore blocked storage.
    }
    setTheme(next);
    setOpen(false);
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => {
          setTheme(savedTheme());
          setOpen((value) => !value);
        }}
        aria-label="المظهر"
        aria-expanded={open}
        className={className}
      >
        <Sun size={20} className="dark:hidden" aria-hidden />
        <Moon size={20} className="hidden dark:block" aria-hidden />
      </button>
      {open && (
        <div
          role="group"
          aria-label="المظهر"
          className="absolute end-0 top-full z-50 mt-2 w-44 animate-fade-in rounded-2xl border border-border bg-surface p-1.5 text-foreground shadow-pop"
        >
          {themes.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={theme === value}
              onClick={() => choose(value)}
              className={cn(
                "flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm hover:bg-surface-2",
                theme === value ? "font-semibold text-primary-strong" : "text-foreground",
              )}
            >
              <Icon size={18} aria-hidden />
              {label}
              {theme === value && <Check size={16} className="ms-auto" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
