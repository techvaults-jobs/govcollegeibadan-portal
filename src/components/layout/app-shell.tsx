"use client"

import * as React from "react"
import { useState } from "react"
import Link from "next/link"
import { signOut } from "next-auth/react"
import type { UserRole } from "@prisma/client"
import { LogOut, Menu, UserCircle2, X } from "lucide-react"
import { Brand } from "./brand"
import { SidebarNav } from "./sidebar"
import { ROLE_LABELS } from "@/lib/roles"

type Props = { user: { name: string; role: UserRole }; termLabel: string | null; children: React.ReactNode }

export function AppShell({ user, termLabel, children }: Props) {
  const [open, setOpen] = useState(false)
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

      {open ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-navy-900/60" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-navy shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <Brand light compact />
              <button onClick={() => setOpen(false)} className="text-white/80" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarNav role={user.role} onNavigate={() => setOpen(false)} />
            </div>
          </aside>
        </div>
      ) : null}

      <header className="no-print sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="h-1 bg-gradient-to-r from-maroon via-maroon to-navy" />
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5 text-navy" />
          </button>
          <div className="lg:hidden">
            <Brand compact />
          </div>
          {termLabel ? (
            <span className="hidden rounded-full bg-gold-50 px-3 py-1 text-xs font-semibold text-gold-700 sm:inline">{termLabel}</span>
          ) : null}
          <div className="ml-auto flex items-center gap-3">
            <Link href="/account" className="flex items-center gap-2 text-sm">
              <UserCircle2 className="h-7 w-7 text-navy" />
              <span className="hidden flex-col leading-tight sm:flex">
                <span className="font-semibold text-navy">{user.name}</span>
                <span className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</span>
              </span>
            </Link>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-maroon"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  )
}
