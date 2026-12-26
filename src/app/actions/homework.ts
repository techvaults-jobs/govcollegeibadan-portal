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
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"

const schema = z.object({
  classSubjectId: z.string().min(1, "Choose the class and subject."),
  title: z.string().min(3, "Give the homework a short title.").max(120),
  details: z.string().min(5, "Say what the students should do.").max(2000),
  link: z.string().url("The link must start with https://").max(500).optional(),
})

export async function setHomework(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("homework.set")
    const data = schema.parse({
      classSubjectId: form.get("classSubjectId") ?? "",
      title: text(form, "title"),
      details: text(form, "details"),
      link: text(form, "link"),
    })
    const dueOn = schoolDay(text(form, "dueOn"))
    if (!dueOn) return fail("Choose the day it is due.")
    if (dueOn < schoolDay(lagosToday())!) return fail("The due date has already passed.")
    const offering = await prisma.classSubject.findUniqueOrThrow({
      where: { id: data.classSubjectId },
      include: { subject: true, classArm: true },
    })
    // A teacher sets homework only for a subject they teach; the principal may set any.
    if (!can(user.role, "scores.any") && offering.teacherId !== user.staffId)
      throw new ActionError("You can only set homework for the classes and subjects you teach.")

    const homework = await prisma.homework.create({ data: { ...data, dueOn, setById: user.id } })
    const students = await prisma.student.findMany({
      where: { classArmId: offering.classArmId, status: "ACTIVE", userId: { not: null } },
      select: { userId: true },
    })
    await notifyUsers(
      students.map((s) => s.userId!),
      { title: `New ${offering.subject.name} homework`, message: `${data.title}, due ${formatDate(dueOn)}.`, actionUrl: "/my/homework" }
    )
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Homework",
      entityId: homework.id,
      detail: { class: offering.classArm.name, subject: offering.subject.name },
    })
    revalidatePath("/homework")
    return ok(`Homework set for ${offering.classArm.name} ${offering.subject.name}, due ${formatDate(dueOn)}.`)
  })
}

export async function deleteHomework(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("homework.set")
    const homework = await prisma.homework.findUniqueOrThrow({ where: { id: String(form.get("homeworkId")) } })
    if (homework.setById !== user.id && !can(user.role, "scores.any")) throw new ActionError("Only the teacher who set it can remove it.")
    await prisma.homework.delete({ where: { id: homework.id } })
    await writeAudit({
      userId: user.id,
      action: "DELETE",
      entityType: "Homework",
      entityId: homework.id,
      detail: { title: homework.title },
    })
    revalidatePath("/homework")
    return ok("Homework removed.")
  })
}

/** A student ticks homework done (or undoes it). Only for their own class's homework. */
export async function toggleHomeworkDone(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user || user.role !== "STUDENT" || !user.studentId) throw new ActionError("Only the student can mark their homework done.")
    const homework = await prisma.homework.findUniqueOrThrow({
      where: { id: String(form.get("homeworkId")) },
      include: { classSubject: true },
    })
    const student = await prisma.student.findUniqueOrThrow({ where: { id: user.studentId } })
    if (student.classArmId !== homework.classSubject.classArmId) throw new ActionError("This homework is not for your class.")
    const key = { homeworkId_studentId: { homeworkId: homework.id, studentId: student.id } }
    const existing = await prisma.homeworkDone.findUnique({ where: key })
    if (existing) await prisma.homeworkDone.delete({ where: key })
    else await prisma.homeworkDone.create({ data: { homeworkId: homework.id, studentId: student.id } })
    revalidatePath("/my/homework")
    return ok(existing ? "Marked as not done." : "Well done! Marked as done.")
  })
}
