import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/session"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { AppShell } from "@/components/layout/app-shell"

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  // A login handed out by the school (or reset by the ICT office) must get a
  // password only its owner knows before anything else is opened.
  const pathname = (await headers()).get("x-pathname") ?? ""
  if (user.mustChangePassword && pathname !== "/account") redirect("/account?first=1")

  const [term, unread, latest] = await Promise.all([
    getCurrentTerm(),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 6 }),
  ])
  const recent = latest.map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    at: n.createdAt.toISOString(),
    read: Boolean(n.readAt),
  }))
  return (
    <AppShell user={{ name: user.name, role: user.role }} termLabel={term ? termLabel(term) : null} unread={unread} recent={recent}>
      {children}
    </AppShell>
  )
}
