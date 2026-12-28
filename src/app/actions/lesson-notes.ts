"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ActionError, assertCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { notifyUsers } from "@/lib/notify"
import { getCurrentTerm } from "@/lib/terms"
import { MAX_TERM_WEEKS } from "@/lib/lesson-notes"

const schema = z.object({
  classSubjectId: z.string().min(1, "Choose the class and subject."),
  week: z.coerce.number().int().min(1).max(MAX_TERM_WEEKS, `A term has at most ${MAX_TERM_WEEKS} weeks.`),
  topic: z.string().min(3, "Write the topic.").max(160),
  objectives: z.string().min(10, "Write what students should be able to do by the end of the week.").max(2000),
  content: z.string().min(20, "Write the lesson content.").max(8000),
  activities: z.string().max(3000).optional(),
  assessment: z.string().max(2000).optional(),
})

/** Submit (or resubmit) a week's note. An approved note is final. */
export async function saveLessonNote(_: ActionState, form: FormData): Promise<ActionState> {
  let saved: string | null = null
  const state = await runAction(async () => {
    const user = await assertCapability("lessons.write")
    const data = schema.parse({
      classSubjectId: form.get("classSubjectId") ?? "",
      week: form.get("week"),
      topic: text(form, "topic"),
      objectives: text(form, "objectives"),
      content: text(form, "content"),
      activities: text(form, "activities"),
      assessment: text(form, "assessment"),
    })
    const term = await getCurrentTerm()
    if (!term) return fail("There is no current term. Ask the administrator to set one.")
    const offering = await prisma.classSubject.findUniqueOrThrow({
      where: { id: data.classSubjectId },
      include: { subject: true, classArm: true },
    })
    if (!can(user.role, "scores.any") && offering.teacherId !== user.staffId)
      throw new ActionError("You can only write lesson notes for the classes and subjects you teach.")
    const key = { classSubjectId_termId_week: { classSubjectId: data.classSubjectId, termId: term.id, week: data.week } }
    const existing = await prisma.lessonNote.findUnique({ where: key })
    if (existing?.status === "APPROVED") return fail(`Week ${data.week}'s note is already approved and cannot be changed.`)
    const fields = {
      topic: data.topic,
      objectives: data.objectives,
      content: data.content,
      activities: data.activities ?? null,
      assessment: data.assessment ?? null,
    }
    const note = await prisma.lessonNote.upsert({
      where: key,
      create: { ...fields, classSubjectId: data.classSubjectId, termId: term.id, week: data.week, authorId: user.id },
      update: { ...fields, status: "SUBMITTED", authorId: user.id },
    })
    await writeAudit({
      userId: user.id,
      action: existing ? "UPDATE" : "CREATE",
      entityType: "LessonNote",
      entityId: note.id,
      detail: { class: offering.classArm.name, subject: offering.subject.name, week: data.week },
    })
    revalidatePath("/lesson-notes")
    saved = note.id
    return ok(`Week ${data.week} note for ${offering.classArm.name} ${offering.subject.name} submitted for review.`)
  })
  if (saved) redirect(`/lesson-notes/${saved}?saved=1`)
  return state
}

export async function reviewLessonNote(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("lessons.review")
    const approve = form.get("decision") === "approve"
    const note = text(form, "note")?.slice(0, 1000) ?? null
    if (!approve && !note) return fail("Say what the teacher should change.")
    const id = String(form.get("noteId"))
    const done = await prisma.lessonNote.updateMany({
      where: { id, status: "SUBMITTED" },
      data: { status: approve ? "APPROVED" : "RETURNED", reviewerId: user.id, reviewNote: note, reviewedAt: new Date() },
    })
    if (done.count === 0) return fail("This note has already been reviewed, or was changed since. Refresh the page.")
    const lesson = await prisma.lessonNote.findUniqueOrThrow({
      where: { id },
      include: { classSubject: { include: { subject: true, classArm: true } } },
    })
    const what = `${lesson.classSubject.classArm.name} ${lesson.classSubject.subject.name}, week ${lesson.week}`
    await notifyUsers([lesson.authorId], {
      title: approve ? `Lesson note approved: ${what}` : `Lesson note returned: ${what}`,
      message: note ?? "Approved.",
      actionUrl: `/lesson-notes/${id}`,
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "LessonNote", entityId: id, detail: { approve, note } })
    revalidatePath("/lesson-notes")
    revalidatePath(`/lesson-notes/${id}`)
    return ok(approve ? "Approved. The teacher has been told." : "Returned to the teacher with your comment.")
  })
}
