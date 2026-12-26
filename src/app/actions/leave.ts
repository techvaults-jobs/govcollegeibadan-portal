"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ActionError, assertCapability, getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { notifyUsers } from "@/lib/notify"
import { LEAVE_LABELS } from "@/lib/options"
import { formatDate, lagosToday, schoolDay, workingDays } from "@/lib/utils"

const schema = z.object({
  type: z.enum(["ANNUAL", "SICK", "CASUAL", "MATERNITY", "PATERNITY", "STUDY", "OTHER"]),
  reason: z.string().min(5, "Give a short reason.").max(300),
  coverNote: z.string().max(300).optional(),
})

export async function requestLeave(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user?.staffId) throw new ActionError("Only staff can request leave.")
    const data = schema.parse({ type: form.get("type"), reason: text(form, "reason"), coverNote: text(form, "coverNote") })
    const startsOn = schoolDay(text(form, "startsOn"))
    const endsOn = schoolDay(text(form, "endsOn"))
    if (!startsOn || !endsOn) return fail("Choose the first and last day of leave.")
    if (endsOn < startsOn) return fail("The last day must be on or after the first day.")
    // Sick leave is often reported after the fact; other leave is asked for ahead.
    if (data.type !== "SICK" && startsOn < schoolDay(lagosToday())!)
      return fail("Leave must start today or later (sick leave may be backdated).")
    const days = workingDays(startsOn, endsOn)
    if (days === 0) return fail("Those dates are all weekend days.")
    if (days > 90) return fail("A single request can be at most 90 working days.")
    const clash = await prisma.leaveRequest.findFirst({
      where: { staffId: user.staffId, status: { in: ["PENDING", "APPROVED"] }, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } },
    })
    if (clash)
      return fail(
        `You already have ${LEAVE_LABELS[clash.type].toLowerCase()} from ${formatDate(clash.startsOn)} to ${formatDate(clash.endsOn)}.`
      )

    const leave = await prisma.leaveRequest.create({ data: { ...data, staffId: user.staffId, startsOn, endsOn, days } })
    const approvers = await prisma.user.findMany({ where: { isActive: true, role: "PRINCIPAL" }, select: { id: true } })
    await notifyUsers(
      approvers.map((a) => a.id).filter((id) => id !== user.id),
      {
        title: `Leave request: ${user.name}`,
        message: `${LEAVE_LABELS[data.type]}, ${formatDate(startsOn)} to ${formatDate(endsOn)} (${days} working day${days === 1 ? "" : "s"}). ${data.reason}`,
        actionUrl: "/leave",
      }
    )
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "LeaveRequest",
      entityId: leave.id,
      detail: { type: data.type, days },
    })
    revalidatePath("/leave")
    return ok(`Request sent: ${days} working day${days === 1 ? "" : "s"} of ${LEAVE_LABELS[data.type].toLowerCase()}.`)
  })
}

export async function decideLeave(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("leave.approve")
    const approve = form.get("decision") === "approve"
    const note = text(form, "note")?.slice(0, 200)
    if (!approve && !note) return fail("Give a reason for declining.")
    const id = String(form.get("leaveId"))
    const mine = await prisma.leaveRequest.findUniqueOrThrow({ where: { id }, include: { staff: true } })
    if (mine.staff.userId === user.id) return fail("Another approver must decide your own leave.")
    const done = await prisma.leaveRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: approve ? "APPROVED" : "DECLINED", decidedById: user.id, decisionNote: note },
    })
    if (done.count === 0) return fail("This request has already been decided.")
    await notifyUsers([mine.staff.userId], {
      title: approve ? "Leave approved" : "Leave declined",
      message: `${LEAVE_LABELS[mine.type]}, ${formatDate(mine.startsOn)} to ${formatDate(mine.endsOn)}.${note ? ` ${note}` : ""}`,
      actionUrl: "/leave",
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "LeaveRequest", entityId: id, detail: { approve } })
    revalidatePath("/leave")
    return ok(approve ? "Leave approved." : "Leave declined.")
  })
}

export async function cancelLeave(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const leave = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: String(form.get("leaveId")) }, include: { staff: true } })
    if (leave.staff.userId !== user.id && !can(user.role, "leave.approve")) throw new ActionError("This is not your leave.")
    const done = await prisma.leaveRequest.updateMany({
      where: { id: leave.id, status: { in: ["PENDING", "APPROVED"] }, endsOn: { gte: schoolDay(lagosToday())! } },
      data: { status: "CANCELLED" },
    })
    if (done.count === 0) return fail("Only leave that has not finished can be cancelled.")
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "LeaveRequest", entityId: leave.id, detail: "cancelled" })
    revalidatePath("/leave")
    return ok("Leave cancelled.")
  })
}
