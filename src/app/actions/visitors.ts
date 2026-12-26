"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { VISIT_PURPOSES } from "@/lib/options"

const schema = z.object({
  name: z.string().min(3, "Write the visitor's full name.").max(80),
  phone: z.string().max(20).optional(),
  purpose: z.enum(VISIT_PURPOSES),
  toSee: z.string().min(2, "Who or which office are they here to see?").max(80),
  badgeNo: z.string().max(10).optional(),
  vehicle: z.string().max(20).optional(),
})

export async function signInVisitor(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("visitors.manage")
    const data = schema.parse({
      name: text(form, "name"),
      phone: text(form, "phone"),
      purpose: form.get("purpose"),
      toSee: text(form, "toSee"),
      badgeNo: text(form, "badgeNo"),
      vehicle: text(form, "vehicle")?.toUpperCase(),
    })
    const studentId = text(form, "studentId") ?? null
    if (data.badgeNo) {
      const taken = await prisma.visitor.findFirst({ where: { badgeNo: data.badgeNo, signedOutAt: null } })
      if (taken) return fail(`Badge ${data.badgeNo} is still with ${taken.name}. Sign them out or use another badge.`)
    }
    const visitor = await prisma.visitor.create({ data: { ...data, studentId, recordedById: user.id } })
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Visitor",
      entityId: visitor.id,
      detail: { name: visitor.name, purpose: visitor.purpose },
    })
    revalidatePath("/visitors")
    return ok(`${visitor.name} signed in${visitor.badgeNo ? ` with badge ${visitor.badgeNo}` : ""}.`)
  })
}

export async function signOutVisitor(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("visitors.manage")
    const id = String(form.get("visitorId"))
    const done = await prisma.visitor.updateMany({ where: { id, signedOutAt: null }, data: { signedOutAt: new Date() } })
    if (done.count === 0) return fail("This visitor has already signed out.")
    const visitor = await prisma.visitor.findUniqueOrThrow({ where: { id } })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Visitor", entityId: id, detail: "signed out" })
    revalidatePath("/visitors")
    return ok(`${visitor.name} signed out${visitor.badgeNo ? `. Collect badge ${visitor.badgeNo}` : ""}.`)
  })
}
