import * as React from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  /** The list this page belongs to, shown as a link above the title. */
  back?: { href: string; label: string }
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="no-print mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-maroon"
          >
            <ChevronLeft className="h-4 w-4" /> {back.label}
          </Link>
        ) : null}
        <h1 className="gold-rule break-words text-[22px] font-bold leading-tight text-navy sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="no-print flex flex-wrap gap-2 [&>*]:max-sm:grow">{actions}</div> : null}
    </div>
  )
}

export function Stat({
  label,
  value,
  hint,
  tone = "navy",
  icon,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  tone?: "navy" | "maroon" | "gold" | "green"
  icon?: React.ReactNode
}) {
  const bar = { navy: "bg-navy", maroon: "bg-maroon", gold: "bg-gold", green: "bg-emerald-600" }[tone]
  return (
    <div className="surface-card relative overflow-hidden p-4 sm:p-5">
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-1.5 break-words font-heading text-xl font-bold text-navy sm:text-2xl">{value}</p>
          {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {icon ? <span className="text-muted-foreground/60">{icon}</span> : null}
      </div>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="surface-card flex flex-col items-center gap-2 px-6 py-14 text-center">
      <p className="font-heading text-lg font-bold text-navy">{title}</p>
      {children ? <div className="max-w-md text-sm text-muted-foreground">{children}</div> : null}
    </div>
  )
}
