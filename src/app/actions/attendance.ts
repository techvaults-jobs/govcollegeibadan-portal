"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"
import { writeAudit } from "@/lib/audit"
import { notifyEachFamily } from "@/lib/notify"

const STATUS = z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"])

/** The form teacher (or the principal) saves the day's register for a class. */
export async function saveAttendance(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("attendance.mark")
    const classArmId = String(form.get("classArmId"))
    const termId = String(form.get("termId"))
    const dayText = String(form.get("date") ?? "")
    const day = schoolDay(dayText)
    if (!day) return fail("Choose a valid date.")
    if (dayText > lagosToday()) return fail("You cannot mark attendance for a day that has not come yet.")

    const arm = await prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
    if (!can(user.role, "results.publish") && arm.formTeacherId !== user.staffId)
      throw new ActionError("Only this class's form teacher or the principal can mark its register.")
    const term = await prisma.term.findUniqueOrThrow({ where: { id: termId } })
    if (term.startsOn && day < term.startsOn) return fail("That day is before the term began.")
    if (term.endsOn && day > term.endsOn) return fail("That day is after the term ended.")

    const students = await prisma.student.findMany({ where: { classArmId, status: "ACTIVE" }, select: { id: true } })
    const rows = students.map((s) => ({ studentId: s.id, status: STATUS.parse(form.get(`status_${s.id}`) ?? "PRESENT") }))
    const before = await prisma.attendance.findMany({ where: { date: day, studentId: { in: students.map((s) => s.id) } } })
    const wasAbsent = new Set(before.filter((m) => m.status === "ABSENT").map((m) => m.studentId))
    await prisma.$transaction(
      rows.map((row) =>
        prisma.attendance.upsert({
          where: { studentId_date: { studentId: row.studentId, date: day } },
          create: { studentId: row.studentId, termId, date: day, status: row.status, markedById: user.id },
          update: { status: row.status, termId, markedById: user.id },
        })
      )
    )
    const absent = rows.filter((r) => r.status === "ABSENT").length
    // Families hear about an absence once, when it is first marked, and only for today.
    if (dayText === lagosToday()) {
      const newlyAbsent = rows.filter((r) => r.status === "ABSENT" && !wasAbsent.has(r.studentId)).map((r) => r.studentId)
      await notifyEachFamily(newlyAbsent, (s) => ({
        title: `${s.firstName} was marked absent today`,
        message: `${s.firstName} was marked absent from ${arm.name} on ${formatDate(day)}. If this is unexpected, please contact the school.`,
        actionUrl: "/dashboard",
      }))
    }
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Attendance",
      entityId: `${arm.name}:${dayText}`,
      detail: { students: rows.length, absent },
    })
    revalidatePath("/attendance")
    return ok(`Register saved for ${arm.name}: ${rows.length - absent} present, ${absent} absent.`)
  })
}
