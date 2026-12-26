"use client"

import { useSyncExternalStore } from "react"
import { cn } from "@/lib/utils"
import { buttonVariants, type ButtonProps } from "@/components/ui/button"

const noChanges = () => () => {}

/** The visible copy of an element (Next keeps hidden copies of earlier pages). */
function visible(id: string) {
  return [...document.querySelectorAll<HTMLElement>(`[id="${id}"]`)].find((el) => el.offsetParent !== null) ?? null
}

/**
 * A page-header button for a form further down the page (on phones and
 * laptops it sits below long lists). Scrolls to it, puts the cursor in its
 * first field and highlights it briefly. Hides itself when the form is not on
 * the page (e.g. the reader may not use it).
 */
export function JumpButton({
  target,
  children,
  variant = "default",
}: {
  target: string
  children: React.ReactNode
  variant?: ButtonProps["variant"]
}) {
  const present = useSyncExternalStore(
    noChanges,
    () => visible(target) !== null,
    () => true
  )
  if (!present) return null
  return (
    <a
      href={`#${target}`}
      className={cn(buttonVariants({ variant }), "no-print")}
      onClick={(event) => {
        const el = visible(target)
        if (!el) return
        event.preventDefault()
        el.scrollIntoView({ behavior: "smooth", block: "start" })
        el.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea, select, [role=combobox]")?.focus({
          preventScroll: true,
        })
        el.classList.add("ring-2", "ring-gold", "ring-offset-2")
        window.setTimeout(() => el.classList.remove("ring-2", "ring-gold", "ring-offset-2"), 1600)
      }}
    >
      {children}
    </a>
  )
}
