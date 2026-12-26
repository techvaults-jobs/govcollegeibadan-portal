"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getCurrentUser, ActionError } from "@/lib/session"
import { runAction, ok } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"

export async function markAllNotificationsRead(_: ActionState, _form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const { count } = await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } })
    revalidatePath("/", "layout")
    return ok(count ? `${count} marked as read.` : "Nothing unread.")
  })
}
