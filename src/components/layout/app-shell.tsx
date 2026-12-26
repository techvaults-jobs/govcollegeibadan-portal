"use client"

import * as React from "react"
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut } from "next-auth/react"
import type { UserRole } from "@prisma/client"
import { Bell, LogOut, Menu, UserCircle2, X } from "lucide-react"
import { Brand } from "./brand"
import { SidebarNav } from "./sidebar"
import { mobileTabsFor, NAV } from "./nav"
import { clearOfflinePages, InstallPrompt } from "./pwa"
import { GlobalSearch } from "./global-search"
import { ROLE_LABELS } from "@/lib/roles"
import { cn } from "@/lib/utils"

type Props = { user: { name: string; role: UserRole }; termLabel: string | null; unread: number; children: React.ReactNode }

function leave() {
  clearOfflinePages()
  signOut({ callbackUrl: "/login" })
}

export function AppShell({ user, termLabel, unread, children }: Props) {
  const [open, setOpen] = useState(false)
  // No page scroll behind an open drawer.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : ""
    return () => {
      document.body.style.overflow = ""
    }
  }, [open])

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Sidebar: navy like the school site's top bar, with the gold rule on the active link. */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-navy lg:flex">
        <div className="border-b border-white/10 px-5 py-4">
          <Brand light compact />
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav role={user.role} />
        </div>
        <p className="border-t border-white/10 px-5 py-3 text-[11px] italic text-white/50">Learning to Serve · Est. 1929</p>
      </aside>

      {/* Phone and tablet drawer */}
      <div
        className={cn("no-print fixed inset-0 z-50 lg:hidden", open ? "pointer-events-auto" : "pointer-events-none")}
        aria-hidden={!open}
      >
        <button
          className={cn("absolute inset-0 bg-navy-900/60 transition-opacity", open ? "opacity-100" : "opacity-0")}
          aria-label="Close menu"
          tabIndex={open ? 0 : -1}
          onClick={() => setOpen(false)}
        />
        <aside
          className={cn(
            "absolute inset-y-0 left-0 flex w-[86%] max-w-xs flex-col bg-navy shadow-xl transition-transform duration-200",
            open ? "translate-x-0" : "-translate-x-full"
          )}
          role="dialog"
          aria-label="Menu"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <Brand light compact />
            <button onClick={() => setOpen(false)} className="rounded-md p-2 text-white/80 hover:bg-white/10" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-3 text-white">
            <UserCircle2 className="h-9 w-9 text-white/70" />
            <div className="min-w-0 leading-tight">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="text-xs text-white/60">{ROLE_LABELS[user.role]}</p>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            <SidebarNav role={user.role} onNavigate={() => setOpen(false)} />
          </div>
          <button
            onClick={leave}
            className="pb-safe flex items-center gap-2 border-t border-white/10 px-5 pt-3 text-sm font-medium text-white/80 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </aside>
      </div>

      <header className="no-print sticky top-0 z-30 border-b bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="h-1 bg-gradient-to-r from-maroon via-maroon to-navy" />
        <div className="flex h-14 items-center gap-2 px-3 sm:px-6">
          <button className="-ml-1 rounded-md p-2 hover:bg-muted lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5 text-navy" />
          </button>
          <div className="min-w-0 lg:hidden">
            <Brand compact />
          </div>
          {termLabel ? (
            <span className="hidden rounded-full bg-gold-50 px-3 py-1 text-xs font-semibold text-gold-700 md:inline">{termLabel}</span>
          ) : null}
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <GlobalSearch role={user.role} />
            <Link
              href="/notifications"
              className="relative rounded-md p-2 text-navy hover:bg-muted"
              aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            >
              <Bell className="h-5 w-5" />
              {unread ? (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-bold leading-none text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
            <Link href="/account" className="flex items-center gap-2 rounded-md p-1.5 text-sm hover:bg-muted" aria-label="My account">
              <UserCircle2 className="h-7 w-7 text-navy" />
              <span className="hidden flex-col leading-tight sm:flex">
                <span className="max-w-[12rem] truncate font-semibold text-navy">{user.name}</span>
                <span className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</span>
              </span>
            </Link>
            <button
              onClick={leave}
              className="hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-maroon sm:inline-flex"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
        <div className="mb-4 lg:hidden">
          <InstallPrompt />
        </div>
        {termLabel ? <p className="mb-3 text-xs font-semibold text-gold-700 md:hidden">{termLabel}</p> : null}
        {children}
      </main>

      <MobileTabs role={user.role} onMenu={() => setOpen(true)} />
    </div>
  )
}

function MobileTabs({ role, onMenu }: { role: UserRole; onMenu: () => void }) {
  const pathname = usePathname()
  const tabs = mobileTabsFor(role)
  const all = NAV.flatMap((s) => s.items.map((i) => i.href))
  const active = all.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0]
  return (
    <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden" aria-label="Main">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {tabs.map((tab) => {
          const isActive = tab.href === active
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={cn(
                  "flex flex-col items-center gap-0.5 px-1 pb-1 pt-2 text-[11px] font-medium",
                  isActive ? "text-maroon" : "text-muted-foreground"
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <span
                  className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", isActive && "bg-maroon-50")}
                >
                  <tab.icon className="h-5 w-5" />
                </span>
                <span className="truncate">{tab.label}</span>
              </Link>
            </li>
          )
        })}
        <li>
          <button
            onClick={onMenu}
            className="flex w-full flex-col items-center gap-0.5 px-1 pb-1 pt-2 text-[11px] font-medium text-muted-foreground"
          >
            <span className="flex h-7 w-12 items-center justify-center rounded-full">
              <Menu className="h-5 w-5" />
            </span>
            Menu
          </button>
        </li>
      </ul>
    </nav>
  )
}
