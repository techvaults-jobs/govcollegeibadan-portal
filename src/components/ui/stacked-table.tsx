"use client"

import * as React from "react"
import { useEffect, useRef } from "react"

/**
 * Copies each column heading onto its cells as `data-label`, so the phone
 * layout can print "Balance  ₦120,000" on each card. Rows added later (a
 * filter, a refresh) are labelled too.
 */
export function StackedTable(props: React.TableHTMLAttributes<HTMLTableElement>) {
  const ref = useRef<HTMLTableElement>(null)
  useEffect(() => {
    const table = ref.current
    if (!table) return
    const label = () => {
      const heads = Array.from(table.querySelectorAll(":scope > thead th")).map(
        (th) => th.getAttribute("data-label") ?? th.textContent?.trim() ?? ""
      )
      table.querySelectorAll(":scope > tbody > tr").forEach((tr) => {
        // A cell spanning several columns (an empty-list message, a Total row) has no single
        // heading, so it gets none; the cells after it line up with their own columns.
        let column = 0
        Array.from(tr.children).forEach((cell) => {
          const span = (cell as HTMLTableCellElement).colSpan || 1
          if (!cell.hasAttribute("data-label")) cell.setAttribute("data-label", span > 1 ? "" : (heads[column] ?? ""))
          column += span
        })
      })
    }
    label()
    const observer = new MutationObserver(label)
    observer.observe(table, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])
  return <table ref={ref} {...props} />
}
