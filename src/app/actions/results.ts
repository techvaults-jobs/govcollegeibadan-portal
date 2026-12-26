"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError, type CurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { scoreRow } from "@/lib/grading"
import { compileClassReports } from "@/lib/reports"
import { getSettings, termLabel } from "@/lib/terms"
import { writeAudit } from "@/lib/audit"
import { notifyEachFamily } from "@/lib/notify"

/** A teacher may enter scores only for subjects assigned to them, and only in the current term. */
async function assertCanScore(user: CurrentUser, classArmId: string, subjectId: string, termId: string) {
  if (can(user.role, "scores.any")) return
  const [offering, term] = await Promise.all([
    prisma.classSubject.findUnique({ where: { classArmId_subjectId: { classArmId, subjectId } } }),
    prisma.term.findUnique({ where: { id: termId } }),
  ])
  if (!offering || !user.staffId || offering.teacherId !== user.staffId)
    throw new ActionError("This subject in this class is not assigned to you.")
  if (!term?.isCurrent) throw new ActionError("Scores for past terms can only be changed by the principal.")
}

/** May this person compile and comment on this class's reports? The form teacher, or the principal. */
async function assertFormTeacher(user: CurrentUser, classArmId: string) {
  if (can(user.role, "results.publish")) return
  const arm = await prisma.classArm.findUnique({ where: { id: classArmId } })
  if (!arm || !user.staffId || arm.formTeacherId !== user.staffId)
    throw new ActionError("Only this class's form teacher or the principal can do that.")
}

const num = (value: FormDataEntryValue | null) => {
  const s = String(value ?? "").trim()
  return s === "" ? null : Number(s)
}

export async function saveScores(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("scores.enter")
    const classArmId = String(form.get("classArmId"))
    const subjectId = String(form.get("subjectId"))
    const termId = String(form.get("termId"))
    await assertCanScore(user, classArmId, subjectId, termId)

    const [arm, settings] = await Promise.all([prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } }), getSettings()])
    const students = await prisma.student.findMany({
      where: { classArmId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
    })

    const writes = []
    const clears: string[] = []
    for (const student of students) {
      const marks = {
        ca1: num(form.get(`ca1_${student.id}`)),
        ca2: num(form.get(`ca2_${student.id}`)),
        exam: num(form.get(`exam_${student.id}`)),
      }
      const row = scoreRow(marks, settings, arm.level)
      if ("error" in row) return fail(`${student.firstName} ${student.lastName}: ${row.error}`)
      if (row.total === null) {
        clears.push(student.id)
        continue
      }
      const data = { ...marks, total: row.total, grade: row.grade, remark: row.remark, enteredById: user.staffId }
      writes.push(
        prisma.score.upsert({
          where: { studentId_subjectId_termId: { studentId: student.id, subjectId, termId } },
          create: { studentId: student.id, subjectId, termId, ...data },
          update: data,
        })
      )
    }
    // A student with every box empty does not take the subject: remove any old row.
    await prisma.$transaction([...writes, prisma.score.deleteMany({ where: { termId, subjectId, studentId: { in: clears } } })])
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Score",
      entityId: `${classArmId}:${subjectId}:${termId}`,
      detail: { saved: writes.length },
    })
    revalidatePath("/results/scores")
    return ok(`Scores saved for ${writes.length} students.`)
  })
}

export async function compileReports(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("results.compile")
    const classArmId = String(form.get("classArmId"))
    const termId = String(form.get("termId"))
    await assertFormTeacher(user, classArmId)
    const result = await compileClassReports(termId, classArmId)
    revalidatePath("/results/reports")
    return ok(
      `Compiled ${result.compiled} report cards${result.withoutScores ? `; ${result.withoutScores} students have no scores yet` : ""}.`
    )
  })
}

export async function saveReportComments(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("results.compile")
    const report = await prisma.termReport.findUniqueOrThrow({
      where: { id: String(form.get("reportId")) },
      include: { student: true, term: true },
    })
    if (!report.student.classArmId) throw new ActionError("The student has no class.")
    await assertFormTeacher(user, report.student.classArmId)

    const traits: Record<string, number> = {}
    for (const [key, value] of form.entries()) {
      if (key.startsWith("trait_") && value !== "") {
        const n = Number(value)
        if (n >= 1 && n <= 5) traits[key.slice(6)] = n
      }
    }
    const present = num(form.get("timesPresent"))
    await prisma.termReport.update({
      where: { id: report.id },
      data: {
        formTeacherComment: text(form, "formTeacherComment") ?? null,
        // Only the principal writes the principal's remark.
        ...(can(user.role, "results.publish") ? { principalComment: text(form, "principalComment") ?? null } : {}),
        // The promotion decision is the principal's, on the third-term card.
        ...(can(user.role, "results.publish") && report.term.name === "THIRD" && form.get("promotion")
          ? { promotion: z.enum(["PROMOTED", "PROMOTED_ON_TRIAL", "REPEAT", "GRADUATING"]).parse(form.get("promotion")) }
          : {}),
        timesPresent: present != null && Number.isInteger(present) && present >= 0 ? present : null,
        traits,
      },
    })
    revalidatePath(`/results/report/${report.studentId}/${report.termId}`)
    return ok("Report saved.")
  })
}

export async function setReportsPublished(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("results.publish")
    const classArmId = String(form.get("classArmId"))
    const termId = String(form.get("termId"))
    const publish = form.get("publish") === "1"
    const arm = await prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
    const updated = await prisma.termReport.updateMany({
      where: { termId, student: { classArmId } },
      data: publish ? { status: "PUBLISHED", publishedAt: new Date() } : { status: "DRAFT", publishedAt: null },
    })
    if (publish && updated.count) {
      const [reports, term] = await Promise.all([
        prisma.termReport.findMany({ where: { termId, student: { classArmId }, status: "PUBLISHED" }, select: { studentId: true } }),
        prisma.term.findUniqueOrThrow({ where: { id: termId }, include: { session: true } }),
      ])
      await notifyEachFamily(
        reports.map((r) => r.studentId),
        (s) => ({
          title: `${termLabel(term)} report card is out`,
          message: `${s.firstName}'s report card for ${termLabel(term)} has been published.`,
          actionUrl: "/my/results",
        })
      )
    }
    await writeAudit({
      userId: user.id,
      action: "PUBLISH",
      entityType: "TermReport",
      entityId: `${arm.name}:${termId}`,
      detail: { publish, count: updated.count },
    })
    revalidatePath("/results/reports")
    return ok(publish ? `${updated.count} report cards published to parents and students.` : `${arm.name} report cards withdrawn.`)
  })
}
