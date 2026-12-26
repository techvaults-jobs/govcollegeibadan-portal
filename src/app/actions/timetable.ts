"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { Weekday } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { WEEKDAYS } from "@/lib/options"
import { TIME, saveClassTimetable, type SlotInput } from "@/lib/timetable"

const periodSchema = z.object({
  name: z.string().min(2, "Name the period, e.g. Period 1 or Short break").max(40),
  startsAt: z.string().regex(TIME, "Start time must look like 08:00"),
  endsAt: z.string().regex(TIME, "End time must look like 08:40"),
})

/** Adds a period to the bell schedule, or changes one (with an id). */
export async function savePeriod(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("timetable.manage")
    const id = text(form, "id")
    const data = periodSchema.parse({ name: text(form, "name"), startsAt: text(form, "startsAt"), endsAt: text(form, "endsAt") })
    if (data.endsAt <= data.startsAt) return fail("The period must end after it starts.")
    const overlapping = await prisma.period.findFirst({
      where: { id: id ? { not: id } : undefined, startsAt: { lt: data.endsAt }, endsAt: { gt: data.startsAt } },
    })
    if (overlapping) return fail(`That overlaps ${overlapping.name} (${overlapping.startsAt}–${overlapping.endsAt}).`)
    const isBreak = form.getAll("isBreak").includes("on")
    if (id && isBreak && (await prisma.timetableSlot.count({ where: { periodId: id } })))
      return fail("Lessons are timetabled in this period. Clear them before making it a break.")
    const period = id
      ? await prisma.period.update({ where: { id }, data: { ...data, isBreak } })
      : await prisma.period.create({ data: { ...data, isBreak } })
    await writeAudit({
      userId: user.id,
      action: id ? "UPDATE" : "CREATE",
      entityType: "Period",
      entityId: period.id,
      detail: { ...data, isBreak },
    })
    revalidatePath("/timetable")
    return ok(`${period.name} (${period.startsAt}–${period.endsAt}) saved.`)
  })
}

export async function deletePeriod(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("timetable.manage")
    const id = String(form.get("id"))
    const lessons = await prisma.timetableSlot.count({ where: { periodId: id } })
    if (lessons) return fail(`${lessons} lessons are timetabled in this period. Clear them from the classes first.`)
    const period = await prisma.period.delete({ where: { id } })
    await writeAudit({ userId: user.id, action: "DELETE", entityType: "Period", entityId: id, detail: { name: period.name } })
    revalidatePath("/timetable")
    return ok(`${period.name} removed.`)
  })
}

/** Saves a class's whole week from the grid: one field per day and period, `slot:MON:<periodId>`. */
export async function saveTimetable(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("timetable.manage")
    const classArmId = String(form.get("classArmId"))
    const entries: SlotInput[] = []
    for (const [key, value] of form.entries()) {
      if (!key.startsWith("slot:") || typeof value !== "string" || !value) continue
      const [, day, periodId] = key.split(":")
      if (!WEEKDAYS.includes(day as Weekday) || !periodId) continue
      entries.push({ day: day as Weekday, periodId, classSubjectId: value })
    }
    const arm = await prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
    const { lessons } = await saveClassTimetable(classArmId, entries)
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Timetable", entityId: arm.name, detail: { lessons } })
    revalidatePath("/timetable")
    return ok(`${arm.name} timetable saved: ${lessons} lessons a week.`)
  })
}
