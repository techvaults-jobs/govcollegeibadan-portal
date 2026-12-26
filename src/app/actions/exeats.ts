"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ExeatStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ActionError, assertCapability, canSeeStudent, getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { docNumber } from "@/lib/doc-number"
import { notifyEachFamily, notifyUsers } from "@/lib/notify"
import { formatDateTime } from "@/lib/utils"

/** "2027-01-10T14:00" from a datetime-local box, read as Lagos time. */
function lagosDateTime(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const date = new Date(`${value}:00+01:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

const MAX_DAYS = 14

const requestSchema = z.object({
  studentId: z.string().min(1, "Choose the student."),
  reason: z.string().min(5, "Say why the student needs to leave.").max(300),
  collectorName: z.string().min(3, "Who will collect the student?").max(80),
  collectorPhone: z.string().max(20).optional(),
})

/** A parent asks for an exeat; staff raising one approve it at the same time. */
export async function requestExeat(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const staff = can(user.role, "exeat.manage")
    if (!staff && !can(user.role, "family.view")) throw new ActionError("You cannot request exeats.")
    const data = requestSchema.parse({
      studentId: form.get("studentId") ?? "",
      reason: text(form, "reason"),
      collectorName: text(form, "collectorName"),
      collectorPhone: text(form, "collectorPhone"),
    })
    if (!(await canSeeStudent(user, data.studentId))) throw new ActionError("You cannot request an exeat for this student.")
    const student = await prisma.student.findUniqueOrThrow({ where: { id: data.studentId }, include: { house: true } })
    if (!student.isBoarder || student.status !== "ACTIVE") return fail("Exeats are for boarders in school.")

    const leaveAt = lagosDateTime(text(form, "leaveAt"))
    const returnBy = lagosDateTime(text(form, "returnBy"))
    if (!leaveAt || !returnBy) return fail("Choose when the student leaves and when they will be back.")
    if (leaveAt.getTime() < Date.now() - 3_600_000) return fail("The leaving time has already passed.")
    if (returnBy <= leaveAt) return fail("The return time must be after the leaving time.")
    if (returnBy.getTime() - leaveAt.getTime() > MAX_DAYS * 86_400_000) return fail(`An exeat can be at most ${MAX_DAYS} days.`)
    const clash = await prisma.exeat.findFirst({
      where: {
        studentId: student.id,
        status: { in: ["REQUESTED", "APPROVED", "OUT"] },
        leaveAt: { lt: returnBy },
        returnBy: { gt: leaveAt },
      },
    })
    if (clash) return fail(`${student.firstName} already has exeat ${clash.number} for that time.`)

    const exeat = await prisma.exeat.create({
      data: {
        ...data,
        number: docNumber("EXT"),
        leaveAt,
        returnBy,
        requestedById: user.id,
        ...(staff ? { status: "APPROVED" as ExeatStatus, decidedById: user.id } : {}),
      },
    })
    if (staff) {
      await notifyEachFamily([student.id], (s) => ({
        title: `Exeat approved for ${s.firstName}`,
        message: `${s.firstName} may leave ${formatDateTime(leaveAt)} with ${data.collectorName}, back by ${formatDateTime(returnBy)}. Pass ${exeat.number}.`,
        actionUrl: "/my/exeats",
      }))
    } else {
      // The house master of the student's house hears first; without one, everyone who approves exeats.
      const master = student.house?.houseMasterId ? await prisma.staff.findUnique({ where: { id: student.house.houseMasterId } }) : null
      const approvers = master
        ? [master.userId]
        : (
            await prisma.user.findMany({ where: { isActive: true, role: { in: ["HOUSE_MASTER", "PRINCIPAL"] } }, select: { id: true } })
          ).map((u) => u.id)
      await notifyUsers(approvers, {
        title: `Exeat request: ${student.firstName} ${student.lastName}`,
        message: `${formatDateTime(leaveAt)} to ${formatDateTime(returnBy)}. ${data.reason}`,
        actionUrl: "/exeats",
      })
    }
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Exeat", entityId: exeat.number, detail: { status: exeat.status } })
    revalidatePath("/exeats")
    revalidatePath("/my/exeats")
    return ok(staff ? `Exeat ${exeat.number} approved. The family has been told.` : `Request ${exeat.number} sent to the house master.`)
  })
}

/** Moves an exeat on one step, only from the status it must be in, and tells the family. */
async function step(
  capability: "exeat.manage" | "exeat.gate",
  form: FormData,
  from: ExeatStatus[],
  to: ExeatStatus,
  extra: object,
  notice: (first: string, e: { number: string; returnBy: Date }) => string
) {
  const user = await assertCapability(capability)
  const id = String(form.get("exeatId"))
  const done = await prisma.exeat.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...extra } })
  if (done.count === 0) return { user, exeat: null }
  const exeat = await prisma.exeat.findUniqueOrThrow({ where: { id }, include: { student: true } })
  await notifyEachFamily([exeat.studentId], (s) => ({
    title: `Exeat ${exeat.number}`,
    message: notice(s.firstName, exeat),
    actionUrl: "/my/exeats",
  }))
  await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Exeat", entityId: exeat.number, detail: { to } })
  revalidatePath("/exeats")
  revalidatePath("/my/exeats")
  return { user, exeat }
}

export async function decideExeat(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const approve = form.get("decision") === "approve"
    const note = text(form, "note")?.slice(0, 200)
    if (!approve && !note) return fail("Give the family a reason for declining.")
    const user = await assertCapability("exeat.manage")
    const { exeat } = await step(
      "exeat.manage",
      form,
      ["REQUESTED"],
      approve ? "APPROVED" : "DECLINED",
      { decidedById: user.id, decisionNote: note },
      (first, e) =>
        approve ? `Approved: ${first} may leave as requested and must be back by ${formatDateTime(e.returnBy)}.` : `Declined: ${note}`
    )
    if (!exeat) return fail("This request has already been dealt with.")
    return ok(approve ? `Exeat ${exeat.number} approved.` : `Exeat ${exeat.number} declined.`)
  })
}

export async function checkOutExeat(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { exeat } = await step(
      "exeat.gate",
      form,
      ["APPROVED"],
      "OUT",
      { checkedOutAt: new Date() },
      (first, e) => `${first} has left school. Back by ${formatDateTime(e.returnBy)}.`
    )
    if (!exeat) return fail("Only an approved exeat can be checked out.")
    return ok(`${exeat.student.firstName} checked out.`)
  })
}

export async function checkInExeat(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { exeat } = await step(
      "exeat.gate",
      form,
      ["OUT"],
      "RETURNED",
      { checkedInAt: new Date() },
      (first) => `${first} is back in school. Thank you.`
    )
    if (!exeat) return fail("This student is not checked out.")
    return ok(`${exeat.student.firstName} checked back in.`)
  })
}

/** A family withdraws a request (or an approved exeat not yet used); staff may cancel any not yet used. */
export async function cancelExeat(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const exeat = await prisma.exeat.findUniqueOrThrow({ where: { id: String(form.get("exeatId")) } })
    if (!can(user.role, "exeat.manage") && !(await canSeeStudent(user, exeat.studentId))) throw new ActionError("This is not your exeat.")
    const done = await prisma.exeat.updateMany({
      where: { id: exeat.id, status: { in: ["REQUESTED", "APPROVED"] } },
      data: { status: "CANCELLED" },
    })
    if (done.count === 0) return fail("Only an exeat not yet used can be cancelled.")
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Exeat", entityId: exeat.number, detail: "cancelled" })
    revalidatePath("/exeats")
    revalidatePath("/my/exeats")
    return ok(`Exeat ${exeat.number} cancelled.`)
  })
}
