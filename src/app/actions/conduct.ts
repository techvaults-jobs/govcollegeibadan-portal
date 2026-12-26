"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ActionError, assertCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { notifyEachFamily } from "@/lib/notify"
import { getCurrentTerm } from "@/lib/terms"
import { INCIDENT_CATEGORIES, MERIT_CATEGORIES, SANCTIONS } from "@/lib/options"

const schema = z.object({
  studentId: z.string().min(1, "Choose the student."),
  kind: z.enum(["MERIT", "INCIDENT"]),
  category: z.string().min(2, "Choose what it was for."),
  points: z.coerce.number().int().min(1, "At least 1 point.").max(10, "At most 10 points."),
  description: z.string().min(5, "Say briefly what happened.").max(500),
  sanction: z.enum(SANCTIONS).optional(),
})

export async function recordConduct(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("conduct.record")
    const data = schema.parse({
      studentId: form.get("studentId") ?? "",
      kind: form.get("kind"),
      category: text(form, "category") ?? "",
      points: text(form, "points") ?? "1",
      description: text(form, "description"),
      sanction: text(form, "sanction"),
    })
    const allowed: readonly string[] = data.kind === "MERIT" ? MERIT_CATEGORIES : INCIDENT_CATEGORIES
    if (!allowed.includes(data.category)) return fail("Choose a category from the list.")
    if (data.kind === "MERIT" && data.sanction) return fail("A merit has no sanction.")
    if (data.kind === "MERIT" && data.points > 5) return fail("A merit is worth 1 to 5 points.")
    const familyTold = form.getAll("familyTold").includes("on")
    const term = await getCurrentTerm()
    const record = await prisma.conductRecord.create({
      data: {
        ...data,
        // Stored signed: merits add to the house, incidents take away.
        points: data.kind === "MERIT" ? data.points : -data.points,
        termId: term?.id ?? null,
        familyTold,
        recordedById: user.id,
      },
      include: { student: true },
    })
    if (familyTold) {
      await notifyEachFamily([record.studentId], (s) =>
        data.kind === "MERIT"
          ? { title: `A merit for ${s.firstName}`, message: `${data.category}: ${data.description}`, actionUrl: "/my/conduct" }
          : {
              title: `${s.firstName}: conduct note`,
              message: `${data.category}: ${data.description}${data.sanction ? ` (${data.sanction.toLowerCase()})` : ""}. Please talk with ${s.firstName} about it, or contact the school.`,
              actionUrl: "/my/conduct",
            }
      )
    }
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "ConductRecord",
      entityId: record.id,
      detail: { kind: data.kind, category: data.category },
    })
    revalidatePath("/conduct")
    revalidatePath(`/students/${record.studentId}`)
    return ok(
      `${data.kind === "MERIT" ? "Merit" : "Incident"} recorded for ${record.student.firstName}${familyTold ? "; the family has been told" : ""}.`
    )
  })
}

export async function deleteConduct(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("conduct.record")
    const record = await prisma.conductRecord.findUniqueOrThrow({ where: { id: String(form.get("recordId")) } })
    if (record.recordedById !== user.id && !can(user.role, "results.publish"))
      throw new ActionError("Only the person who recorded it, or the principal, can remove it.")
    await prisma.conductRecord.delete({ where: { id: record.id } })
    await writeAudit({
      userId: user.id,
      action: "DELETE",
      entityType: "ConductRecord",
      entityId: record.id,
      detail: { category: record.category },
    })
    revalidatePath("/conduct")
    revalidatePath(`/students/${record.studentId}`)
    return ok("Record removed.")
  })
}
