"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import type { UserRole } from "@prisma/client"
import { CornerDownLeft, Loader2, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { navFor } from "./nav"

type Hit = { title: string; subtitle?: string; href: string }

const SEARCHES_RECORDS: UserRole[] = ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER", "NURSE"]
type Group = { label: string; items: Hit[] }

/**
 * One box to find anything: pages of the portal by name, and (for staff) students, classes,
 * invoices, receipts and parents. Opens from the header or with Ctrl+K / ⌘K or "/".
 */
export function GlobalSearch({ role }: { role: UserRole }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [remote, setRemote] = useState<Group[]>([])
  const [loading, setLoading] = useState(false)
  const [cursor, setCursor] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  // Roles that can search records (students, invoices…); everyone else searches pages.
  const staff = SEARCHES_RECORDS.includes(role)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const typing =
        event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))
      if ((event.key === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Records from the server, a moment after typing stops; older answers are dropped.
  useEffect(() => {
    if (!staff || q.trim().length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: controller.signal })
        if (res.ok) setRemote((await res.json()).groups)
      } catch {
        // Aborted by the next keystroke, or offline: keep what is shown.
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, staff])

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const pages = navFor(role)
      .flatMap((s) => s.items.map((i) => ({ title: i.label, subtitle: s.title, href: i.href })))
      .filter((p) => !term || p.title.toLowerCase().includes(term) || p.subtitle.toLowerCase().includes(term))
      .slice(0, term ? 6 : 8)
    const found = term.length >= 2 ? remote : []
    return [...(pages.length ? [{ label: term ? "Pages" : "Go to", items: pages }] : []), ...found]
  }, [q, remote, role])
  const flat = groups.flatMap((g) => g.items)
  const active = Math.min(cursor, Math.max(flat.length - 1, 0))

  function go(hit: Hit | undefined) {
    if (!hit) return
    setOpen(false)
    router.push(hit.href)
  }

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) {
      setQ("")
      setRemote([])
      setCursor(0)
    }
  }

  let index = -1
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Trigger asChild>
        <button
          className="flex h-9 items-center gap-2 rounded-md p-2 text-sm text-muted-foreground hover:bg-muted md:w-72 md:border md:bg-background md:px-3 md:hover:border-foreground/30 md:hover:bg-background"
          aria-label="Search"
        >
          <Search className="h-5 w-5 shrink-0 text-navy md:h-4 md:w-4 md:text-muted-foreground" />
          <span className="hidden flex-1 text-left md:inline">{staff ? "Search students and more…" : "Search the portal…"}</span>
          <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] md:inline">Ctrl K</kbd>
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-900/55 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-x-0 top-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden border bg-card shadow-2xl duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2 sm:top-[10vh] sm:w-[calc(100%-2rem)] sm:rounded-lg"
          aria-describedby={undefined}
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <div className="flex items-center gap-3 border-b px-4 pt-[env(safe-area-inset-top)]">
            <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setCursor(0)
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault()
                  const next = (active + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % Math.max(flat.length, 1)
                  setCursor(next)
                  list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" })
                } else if (e.key === "Enter") {
                  e.preventDefault()
                  go(flat[active])
                }
              }}
              placeholder={staff ? "Name, admission no., invoice or receipt number, page…" : "Which page? e.g. calendar"}
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/70"
              aria-label="Search"
              enterKeyHint="go"
            />
            {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
            <DialogPrimitive.Close className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground sm:hidden">
              Close
            </DialogPrimitive.Close>
          </div>
          <div ref={list} className="overflow-y-auto overscroll-contain p-2" role="listbox">
            {flat.length === 0 ? (
              <p className="px-3 py-10 text-center text-sm text-muted-foreground">
                {q.trim().length < 2 ? "Type at least two letters." : loading ? "Searching…" : `Nothing found for “${q.trim()}”.`}
              </p>
            ) : null}
            {groups.map((group) => (
              <div key={group.label} className="mb-1">
                <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group.label}</p>
                {group.items.map((hit) => {
                  index++
                  const mine = index
                  return (
                    <button
                      key={`${group.label}:${hit.href}`}
                      data-index={mine}
                      role="option"
                      aria-selected={mine === active}
                      onMouseMove={() => setCursor(mine)}
                      onClick={() => go(hit)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm",
                        mine === active ? "bg-navy text-white" : "hover:bg-muted"
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{hit.title}</span>
                        {hit.subtitle ? (
                          <span className={cn("block truncate text-xs", mine === active ? "text-white/70" : "text-muted-foreground")}>
                            {hit.subtitle}
                          </span>
                        ) : null}
                      </span>
                      {mine === active ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-70" /> : null}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <p className="hidden border-t px-4 py-2 text-[11px] text-muted-foreground sm:block">↑ ↓ to move · Enter to open · Esc to close</p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
