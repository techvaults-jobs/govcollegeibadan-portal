"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { UserRole } from "@prisma/client"
import { cn } from "@/lib/utils"
import { navFor, NAV } from "./nav"

/** The longest menu link that starts the current address is the one lit up. */
function activeHref(pathname: string) {
  const all = NAV.flatMap((s) => s.items.map((i) => i.href))
  return all.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0]
}

export function SidebarNav({ role, onNavigate }: { role: UserRole; onNavigate?: () => void }) {
  const pathname = usePathname()
  const active = activeHref(pathname)
  return (
    <nav className="flex flex-col gap-5 px-3 py-4">
      {navFor(role).map((section) => (
        <div key={section.title}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">{section.title}</p>
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const isActive = item.href === active
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-3 rounded-md border-l-[3px] px-3 py-2 text-sm font-medium transition-colors",
                      isActive ? "border-gold bg-white/10 text-white" : "border-transparent text-white/75 hover:bg-white/5 hover:text-white"
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
