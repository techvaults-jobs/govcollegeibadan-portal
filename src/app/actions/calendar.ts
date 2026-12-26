"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { schoolDay } from "@/lib/utils"

const schema = z.object({
  title: z.string().min(3, "Give the event a name.").max(120),
  category: z.enum(["ACADEMIC", "EXAM", "HOLIDAY", "MEETING", "SPORTS", "OTHER"]),
  audience: z.enum(["EVERYONE", "STAFF", "PARENTS", "STUDENTS"]),
  description: z.string().max(500).optional(),
})

export async function createEvent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("calendar.manage")
    const data = schema.parse({
      title: text(form, "title"),
      category: form.get("category"),
      audience: form.get("audience"),
      description: text(form, "description"),
    })
    const startsOn = schoolDay(text(form, "startsOn"))
    if (!startsOn) return fail("Choose the date.")
    const endText = text(form, "endsOn")
    const endsOn = endText ? schoolDay(endText) : null
    if (endText && !endsOn) return fail("The end date is not a real date.")
    if (endsOn && endsOn < startsOn) return fail("The event must end on or after the day it starts.")
    const event = await prisma.schoolEvent.create({
      data: { ...data, startsOn, endsOn: endsOn && endsOn > startsOn ? endsOn : null, createdById: user.id },
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "SchoolEvent", entityId: event.id, detail: { title: event.title } })
    revalidatePath("/calendar")
    revalidatePath("/dashboard")
    return ok(`${event.title} added to the calendar.`)
  })
}

export async function deleteEvent(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("calendar.manage")
    const event = await prisma.schoolEvent.delete({ where: { id: String(form.get("id")) } })
    await writeAudit({ userId: user.id, action: "DELETE", entityType: "SchoolEvent", entityId: event.id, detail: { title: event.title } })
    revalidatePath("/calendar")
    revalidatePath("/dashboard")
    return ok(`${event.title} removed.`)
  })
}
