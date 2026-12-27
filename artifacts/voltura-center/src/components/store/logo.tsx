import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("flex shrink-0 items-center gap-2.5", className)} aria-label={`${site.name} — الرئيسية`}>
      <Image src="/brand/logo-mark.svg" alt="" width={1512} height={617} priority className="h-7 w-auto sm:h-8" />
      {!compact && (
        <Image src="/brand/logo-word.svg" alt="" width={1510} height={132} priority className="hidden h-3 w-auto sm:block lg:h-3.5" />
      )}
    </Link>
  );
}
