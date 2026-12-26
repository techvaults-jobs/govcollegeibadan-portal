"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { SickBayOutcome } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { notifyEachFamily } from "@/lib/notify"

const OUTCOMES = ["RETURNED_TO_CLASS", "RESTING_IN_SICK_BAY", "REFERRED_TO_HOSPITAL", "SENT_HOME"] as const
const NOTICE: Record<SickBayOutcome, string> = {
  RETURNED_TO_CLASS: "was seen and has gone back to class",
  RESTING_IN_SICK_BAY: "is resting in the sick bay",
  REFERRED_TO_HOSPITAL: "has been taken to hospital. The school will call you",
  SENT_HOME: "is being sent home. Please arrange to collect",
}

const visitSchema = z.object({
  studentId: z.string().min(1, "Choose the student."),
  complaint: z.string().min(3, "Say what the student came in with.").max(200),
  treatment: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
  outcome: z.enum(OUTCOMES),
})

export async function recordVisit(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("health.record")
    const data = visitSchema.parse({
      studentId: form.get("studentId") ?? "",
      complaint: text(form, "complaint"),
      treatment: text(form, "treatment"),
      notes: text(form, "notes"),
      outcome: form.get("outcome"),
    })
    const tempText = text(form, "temperature")
    const temperature = tempText ? Number(tempText) : null
    if (temperature != null && !(temperature >= 34 && temperature <= 43)) return fail("Temperature should be in °C, between 34 and 43.")
    const visit = await prisma.sickBayVisit.create({
      data: {
        ...data,
        temperature,
        recordedById: user.id,
        // Nothing to discharge from when the student went straight back or straight home.
        dischargedAt: data.outcome === "RETURNED_TO_CLASS" || data.outcome === "SENT_HOME" ? new Date() : null,
      },
      include: { student: true },
    })
    await notifyEachFamily([visit.studentId], (s) => ({
      title:
        data.outcome === "REFERRED_TO_HOSPITAL" || data.outcome === "SENT_HOME"
          ? `Urgent: ${s.firstName} at the sick bay`
          : `${s.firstName} visited the sick bay`,
      message: `${s.firstName} came to the sick bay with: ${data.complaint}. ${s.firstName} ${NOTICE[data.outcome]}.`,
    }))
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "SickBayVisit",
      entityId: visit.id,
      detail: { outcome: data.outcome },
    })
    revalidatePath("/sick-bay")
    revalidatePath(`/students/${visit.studentId}`)
    return ok(`Visit recorded for ${visit.student.firstName}. The family has been told.`)
  })
}

/** Back to class (or home from hospital): closes an open visit and tells the family. */
export async function dischargeVisit(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("health.record")
    const id = String(form.get("visitId"))
    const done = await prisma.sickBayVisit.updateMany({
      where: { id, dischargedAt: null },
      data: { dischargedAt: new Date(), notes: text(form, "notes") },
    })
    if (done.count === 0) return fail("This visit is already closed.")
    const visit = await prisma.sickBayVisit.findUniqueOrThrow({ where: { id }, include: { student: true } })
    await notifyEachFamily([visit.studentId], (s) => ({
      title: `${s.firstName} has been discharged`,
      message: `${s.firstName} has left the sick bay and is back to normal school activities.`,
    }))
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "SickBayVisit", entityId: id, detail: "discharged" })
    revalidatePath("/sick-bay")
    revalidatePath(`/students/${visit.studentId}`)
    return ok(`${visit.student.firstName} discharged.`)
  })
}

/** Allergies, conditions and blood group on the student's record, kept by the nurse. */
export async function saveHealthDetails(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("health.record")
    const id = String(form.get("studentId"))
    const bloodGroup = text(form, "bloodGroup")
    if (bloodGroup && !/^(A|B|AB|O)[+-]$/.test(bloodGroup)) return fail("Blood group should look like O+ or AB-.")
    await prisma.student.update({
      where: { id },
      data: { bloodGroup: bloodGroup ?? null, medicalNotes: text(form, "medicalNotes")?.slice(0, 1000) ?? null },
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Student", entityId: id, detail: "health details" })
    revalidatePath(`/students/${id}`)
    return ok("Health details saved.")
  })
}
