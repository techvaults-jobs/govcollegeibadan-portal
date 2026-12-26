import type { Metadata } from "next"
import { Bell, ChevronRight } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/session"
import { cn, formatDateTime } from "@/lib/utils"
import { markAllNotificationsRead } from "@/app/actions/notifications"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card } from "@/components/ui/card"

export const metadata: Metadata = { title: "Notifications" }

export default async function NotificationsPage() {
  const user = await requireUser()
  const items = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 })
  const unread = items.filter((n) => !n.readAt).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Payments, bills, results and orders that concern you. The latest 100 are kept here."
        actions={
          unread ? (
            <ActionForm action={markAllNotificationsRead}>
              <SubmitButton variant="outline">Mark all as read</SubmitButton>
            </ActionForm>
          ) : null
        }
      />
      {items.length === 0 ? (
        <EmptyState title="No notifications yet">
          <p className="text-sm text-muted-foreground">You will see payments, new bills, results and store orders here.</p>
        </EmptyState>
      ) : (
        <Card className="divide-y overflow-hidden">
          {items.map((n) => (
            // A plain link: the route marks it read, so it must not be prefetched.
            <a
              key={n.id}
              href={`/notifications/open/${n.id}`}
              className={cn("flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/50", !n.readAt && "bg-gold-50/60")}
            >
              <span className={cn("mt-1 rounded-full p-1.5", n.readAt ? "bg-muted text-muted-foreground" : "bg-maroon text-white")}>
                <Bell className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm", n.readAt ? "font-medium text-foreground" : "font-semibold text-navy")}>{n.title}</span>
                <span className="block text-sm text-muted-foreground">{n.message}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</span>
              </span>
              <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" />
            </a>
          ))}
        </Card>
      )}
    </div>
  )
}
