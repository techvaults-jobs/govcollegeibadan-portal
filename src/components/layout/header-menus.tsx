"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import type { UserRole } from "@prisma/client"
import { Bell, BellOff, CheckCheck, KeyRound, LogOut, UserCircle2 } from "lucide-react"
import { markAllNotificationsRead } from "@/app/actions/notifications"
import { ROLE_LABELS } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown"

export type RecentNotice = { id: string; title: string; message: string; at: string; read: boolean }

const AGO = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
/** "5 minutes ago", "yesterday": relative to when the panel is opened. */
function ago(iso: string) {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  if (Math.abs(minutes) < 60) return AGO.format(minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return AGO.format(hours, "hour")
  return AGO.format(Math.round(hours / 24), "day")
}

/** The bell: the latest notices in a panel, without leaving the page. */
export function NotificationMenu({ unread, recent }: { unread: number; recent: RecentNotice[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Dropdown>
      <DropdownTrigger
        className="relative rounded-md p-2 text-navy outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="h-5 w-5" />
        {unread ? (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-bold leading-none text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </DropdownTrigger>
      <DropdownContent className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-heading text-base font-bold text-navy">Notifications</p>
          {unread ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await markAllNotificationsRead(null, new FormData())
                  router.refresh()
                })
              }
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-secondary hover:bg-muted disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          ) : null}
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-1.5">
          {recent.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
              <BellOff className="h-6 w-6" />
              Nothing yet. Payments, bills, results and messages will appear here.
            </div>
          ) : null}
          {recent.map((n) => (
            <DropdownItem key={n.id} asChild className="items-start">
              {/* A plain link: opening it marks the notice read, so it must not be prefetched. */}
              <a href={`/notifications/open/${n.id}`}>
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-maroon")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate", n.read ? "text-foreground" : "font-semibold text-navy")}>{n.title}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{n.message}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{ago(n.at)}</span>
                </span>
              </a>
            </DropdownItem>
          ))}
        </div>
        <div className="border-t p-1.5">
          <DropdownItem onSelect={() => router.push("/notifications")} className="justify-center font-semibold text-secondary">
            See all notifications
          </DropdownItem>
        </div>
      </DropdownContent>
    </Dropdown>
  )
}

/** The person's own menu: who they are, their account, and signing out. */
export function AccountMenu({ name, role, onSignOut }: { name: string; role: UserRole; onSignOut: () => void }) {
  // Items navigate after the menu has closed, rather than holding links, so the menu is never mid-close when the page changes.
  const router = useRouter()
  return (
    <Dropdown>
      <DropdownTrigger
        className="flex items-center gap-2 rounded-md p-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
        aria-label="Account menu"
      >
        <UserCircle2 className="h-7 w-7 text-navy" />
        <span className="hidden flex-col text-left leading-tight sm:flex">
          <span className="max-w-[12rem] truncate font-semibold text-navy">{name}</span>
          <span className="text-xs text-muted-foreground">{ROLE_LABELS[role]}</span>
        </span>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>
          <span className="block truncate font-semibold text-navy">{name}</span>
          <span className="block text-xs text-muted-foreground">{ROLE_LABELS[role]}</span>
        </DropdownLabel>
        <DropdownSeparator />
        <DropdownItem onSelect={() => router.push("/account")}>
          <UserCircle2 /> My account
        </DropdownItem>
        <DropdownItem onSelect={() => router.push("/account#password")}>
          <KeyRound /> Change password
        </DropdownItem>
        <DropdownItem onSelect={() => router.push("/notifications")}>
          <Bell /> Notifications
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem onSelect={onSignOut} className="text-maroon [&_svg]:text-maroon">
          <LogOut /> Sign out
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  )
}
