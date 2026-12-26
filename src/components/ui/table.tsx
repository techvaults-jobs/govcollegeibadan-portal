import * as React from "react"
import { cn } from "@/lib/utils"
import { StackedTable } from "./stacked-table"

/**
 * On phones every row becomes a card: each cell shows its column heading on
 * the left (globals.css `.stack-sm`). Pass `stack={false}` for grids that
 * must stay a grid, which then scroll sideways instead.
 */
export function Table({ className, stack = true, ...props }: React.HTMLAttributes<HTMLTableElement> & { stack?: boolean }) {
  return (
    <div className="relative w-full overflow-x-auto">
      {stack ? (
        <StackedTable className={cn("stack-sm w-full caption-bottom text-sm", className)} {...props} />
      ) : (
        <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
      )}
    </div>
  )
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-navy-50/60 [&_tr]:border-b", className)} {...props} />
}

export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />
}

export function TR({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("border-b transition-colors hover:bg-muted/40", className)} {...props} />
}

export function TH({ className, children, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  // A column of buttons has no visible heading; screen readers still need one, phone cards do not.
  const empty = children === undefined || children === null || children === ""
  return (
    <th
      data-label={empty ? "" : undefined}
      className={cn(
        "h-10 whitespace-nowrap px-3 text-left align-middle text-xs font-semibold uppercase tracking-wide text-navy",
        className
      )}
      {...props}
    >
      {empty ? <span className="sr-only">Actions</span> : children}
    </th>
  )
}

export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-3 py-2.5 align-middle", className)} {...props} />
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-10 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  )
}
