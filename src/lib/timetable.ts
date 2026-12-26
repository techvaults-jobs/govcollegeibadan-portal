import "server-only"
import type { Weekday } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/errors"
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/options"

/** Today in Lagos as a school weekday, or null at the weekend. */
export function lagosWeekday(now = new Date()): Weekday | null {
  const day = new Date(now.getTime() + 60 * 60 * 1000).getUTCDay() // 0 Sunday … 6 Saturday
  return day >= 1 && day <= 5 ? WEEKDAYS[day - 1] : null
}

/** The time in Lagos as "HH:MM", to compare with the bell schedule. */
export function lagosClock(now = new Date()) {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(11, 16)
}

/** "08:00"-style times only, so they sort and compare as text. */
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export const listPeriods = () => prisma.period.findMany({ orderBy: [{ startsAt: "asc" }, { sortOrder: "asc" }] })

export type SlotInput = { day: Weekday; periodId: string; classSubjectId: string }

/**
 * Replaces a class's whole week. Every subject must be one this class takes,
 * no lesson may sit in a break, and no teacher may be in two classes in the
 * same period. Checked inside the transaction, so two people timetabling
 * different classes at once cannot double-book a teacher.
 */
export async function saveClassTimetable(classArmId: string, entries: SlotInput[]) {
  return prisma.$transaction(async (tx) => {
    const [offerings, periods] = await Promise.all([
      tx.classSubject.findMany({ where: { classArmId }, include: { subject: true, teacher: { include: { user: true } } } }),
      tx.period.findMany(),
    ])
    const offering = new Map(offerings.map((o) => [o.id, o]))
    const period = new Map(periods.map((p) => [p.id, p]))
    for (const entry of entries) {
      if (!offering.has(entry.classSubjectId))
        throw new UserError("A subject on the timetable is not taken by this class. Refresh and try again.")
      const p = period.get(entry.periodId)
      if (!p) throw new UserError("A period no longer exists. Refresh and try again.")
      if (p.isBreak) throw new UserError(`${p.name} is a break; lessons cannot go there.`)
    }

    await tx.timetableSlot.deleteMany({ where: { classArmId } })
    if (entries.length) await tx.timetableSlot.createMany({ data: entries.map((e) => ({ ...e, classArmId })) })

    // Teachers now booked elsewhere in the same day and period.
    const teacherIds = [...new Set(entries.map((e) => offering.get(e.classSubjectId)!.teacherId).filter((id): id is string => Boolean(id)))]
    if (teacherIds.length) {
      const elsewhere = await tx.timetableSlot.findMany({
        where: { classArmId: { not: classArmId }, classSubject: { teacherId: { in: teacherIds } } },
        include: { classArm: true, classSubject: { include: { subject: true } } },
      })
      const clashes: string[] = []
      for (const entry of entries) {
        const mine = offering.get(entry.classSubjectId)!
        if (!mine.teacherId) continue
        const other = elsewhere.find(
          (s) => s.day === entry.day && s.periodId === entry.periodId && s.classSubject.teacherId === mine.teacherId
        )
        if (other)
          clashes.push(
            `${WEEKDAY_LABELS[entry.day]} ${period.get(entry.periodId)!.name}: ${mine.teacher?.user.name ?? "the teacher"} already teaches ${other.classSubject.subject.name} in ${other.classArm.name}`
          )
      }
      if (clashes.length) {
        const shown = clashes.slice(0, 4).join("; ")
        throw new UserError(`Teacher clash. ${shown}${clashes.length > 4 ? `; and ${clashes.length - 4} more` : ""}. Nothing was saved.`)
      }
    }
    return { lessons: entries.length }
  })
}

/** A staff member's week across every class they teach. */
export function teacherSlots(staffId: string) {
  return prisma.timetableSlot.findMany({
    where: { classSubject: { teacherId: staffId } },
    include: { classArm: true, classSubject: { include: { subject: true } } },
  })
}

/** A class's week, with each lesson's subject and teacher. */
export function classSlots(classArmId: string) {
  return prisma.timetableSlot.findMany({
    where: { classArmId },
    include: { classSubject: { include: { subject: true, teacher: { include: { user: true } } } } },
  })
}
