import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", {
  variants: {
    variant: {
      default: "border-transparent bg-navy-50 text-navy",
      maroon: "border-transparent bg-maroon-50 text-maroon",
      gold: "border-transparent bg-gold-50 text-gold-700",
      success: "border-transparent bg-emerald-50 text-emerald-700",
      warning: "border-transparent bg-amber-50 text-amber-700",
      danger: "border-transparent bg-red-50 text-red-700",
      muted: "border-transparent bg-muted text-muted-foreground",
      outline: "text-foreground",
    },
  },
  defaultVariants: { variant: "default" },
})

export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

const STATUS_VARIANT: Record<string, VariantProps<typeof badgeVariants>["variant"]> = {
  PAID: "success",
  SUCCESS: "success",
  PUBLISHED: "success",
  ACTIVE: "success",
  COLLECTED: "success",
  READY: "default",
  PART_PAID: "warning",
  PENDING: "warning",
  PENDING_PAYMENT: "warning",
  DRAFT: "muted",
  UNPAID: "danger",
  FAILED: "danger",
  REVERSED: "danger",
  ABSENT: "danger",
  LATE: "warning",
  EXCUSED: "default",
  ABANDONED: "muted",
  CANCELLED: "muted",
  WITHDRAWN: "muted",
  SUSPENDED: "danger",
  GRADUATED: "gold",
}

/** A status word in the colour that matches its meaning everywhere in the portal. */
export function StatusBadge({ status }: { status: string }) {
  const label = status.toLowerCase().replace(/_/g, " ")
  return (
    <Badge variant={STATUS_VARIANT[status] ?? "muted"} className="capitalize">
      {label}
    </Badge>
  )
}
