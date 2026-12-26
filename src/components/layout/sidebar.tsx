"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { UserRole } from "@prisma/client"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { navFor, NAV } from "./nav"

/** The longest menu link that starts the current address is the one lit up. */
function activeHref(pathname: string) {
  const all = NAV.flatMap((s) => s.items.map((i) => i.href))
  return all.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0]
}

// Folded menu sections, remembered on this device. Storage can be missing or
// blocked (private mode), in which case everything simply starts open.
const KEY = "gci-nav-folded"
const EVENT = "gci-nav-folded"
function readFolded() {
  try {
    return localStorage.getItem(KEY) ?? "[]"
  } catch {
    return "[]"
  }
}
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(EVENT, onChange)
  }
}
function toggle(title: string, folded: string[]) {
  const next = folded.includes(title) ? folded.filter((t) => t !== title) : [...folded, title]
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Not remembered; fine.
  }
  window.dispatchEvent(new Event(EVENT))
}

export function SidebarNav({ role, onNavigate }: { role: UserRole; onNavigate?: () => void }) {
  const pathname = usePathname()
  const active = activeHref(pathname)
  const raw = useSyncExternalStore(subscribe, readFolded, () => "[]")
  let folded: string[] = []
  try {
    folded = JSON.parse(raw)
  } catch {
    folded = []
  }
  const sections = navFor(role)

  return (
    <nav className="flex flex-col gap-3 px-3 py-4">
      {sections.map((section) => {
        const holdsActive = section.items.some((i) => i.href === active)
        // The section you are in never folds away; a section with one link never folds.
        const canFold = section.items.length > 1 && sections.length > 1
        const open = !canFold || holdsActive || !folded.includes(section.title)
        return (
          <div key={section.title}>
            {canFold ? (
              <button
                onClick={() => !holdsActive && toggle(section.title, folded)}
                className="group mb-1 flex w-full items-center justify-between rounded px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45 hover:text-white/70"
                aria-expanded={open}
              >
                {section.title}
                {holdsActive ? null : <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !open && "-rotate-90")} />}
              </button>
            ) : (
              <p className="mb-1 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">{section.title}</p>
            )}
            {open ? (
              <ul className="flex flex-col gap-0.5">
                {section.items.map((item) => {
                  const isActive = item.href === active
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-md border-l-[3px] px-3 py-2 text-sm font-medium transition-colors",
                          isActive
                            ? "border-gold bg-white/10 text-white"
                            : "border-transparent text-white/75 hover:bg-white/5 hover:text-white"
                        )}
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </div>
        )
      })}
    </nav>
  )
}
