import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"

export const dynamic = "force-dynamic"

/** Opens a notification: marks it read (only the owner's) and goes to the page it is about. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  if (!user) return NextResponse.redirect(new URL("/login", request.url))
  const notice = await prisma.notification.findFirst({ where: { id, userId: user.id } })
  if (notice && !notice.readAt) await prisma.notification.update({ where: { id }, data: { readAt: new Date() } })
  // Only paths inside the portal, never another site.
  const target = notice?.actionUrl?.startsWith("/") && !notice.actionUrl.startsWith("//") ? notice.actionUrl : "/notifications"
  return NextResponse.redirect(new URL(target, request.url))
}
