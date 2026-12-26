import { cn } from "@/lib/utils"

/** A passport photo, or the person's initials when there is none. */
export function Avatar({ src, initials, className }: { src?: string | null; initials: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-navy-50 font-heading font-bold text-navy/50",
        className
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by our own authenticated route, not optimisable
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </span>
  )
}
