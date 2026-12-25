import Image from "next/image"
import Link from "next/link"
import { cn } from "@/lib/utils"

/** The school crest and name, as in the header of governmentcollegeibadan.com. */
export function Brand({ className, light = false, compact = false }: { className?: string; light?: boolean; compact?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-3", className)}>
      <Image src="/brand/shield.png" alt="Government College Ibadan crest" width={compact ? 34 : 42} height={compact ? 40 : 49} priority />
      <span className="flex flex-col leading-none">
        <span className={cn("font-heading text-[17px] font-bold uppercase tracking-wide", light ? "text-white" : "text-navy")}>
          Government College
        </span>
        <span className={cn("font-heading text-[13px] font-semibold uppercase tracking-[0.25em]", light ? "text-gold" : "text-maroon")}>
          Ibadan
        </span>
      </span>
    </Link>
  )
}
