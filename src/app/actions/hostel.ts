"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { hostelFeePaid } from "@/lib/invoices"
import { writeAudit } from "@/lib/audit"

export async function allocateBed(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("hostel.manage")
    const studentId = String(form.get("studentId"))
    const termId = String(form.get("termId"))
    const houseId = String(form.get("houseId"))
    const room = text(form, "room") ?? null
    const bed = text(form, "bed") ?? null
    if (room && bed) {
      const taken = await prisma.hostelAllocation.findFirst({
        where: { termId, houseId, room, bed, NOT: { studentId } },
        include: { student: true },
      })
      if (taken) return fail(`Room ${room}, bed ${bed} is already given to ${taken.student.firstName} ${taken.student.lastName}.`)
    }
    await prisma.$transaction([
      prisma.hostelAllocation.upsert({
        where: { studentId_termId: { studentId, termId } },
        create: { studentId, termId, houseId, room, bed },
        update: { houseId, room, bed },
      }),
      prisma.student.update({ where: { id: studentId }, data: { houseId } }),
    ])
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "HostelAllocation",
      entityId: studentId,
      detail: { houseId, room, bed },
    })
    revalidatePath("/hostel")
    return ok("Bed space saved.")
  })
}

/**
 * The house master ticks what a boarder brought at resumption. It opens only
 * once the hostel fee is paid: a boarder whose hostel fee is outstanding is
 * sent to the bursary before being checked in.
 */
export async function saveChecklist(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("hostel.manage")
    const studentId = String(form.get("studentId"))
    const termId = String(form.get("termId"))
    if (!(await hostelFeePaid(studentId, termId)))
      throw new ActionError("The hostel fee for this term is not paid yet. Send the parent to the bursary first.")

    const items = await prisma.checklistItem.findMany({ where: { isActive: true }, select: { id: true } })
    const ticked = new Set(form.getAll("items").map(String))
    const keep = items.filter((i) => ticked.has(i.id)).map((i) => i.id)
    await prisma.$transaction([
      prisma.checklistTick.deleteMany({ where: { studentId, termId, itemId: { notIn: keep } } }),
      prisma.checklistTick.createMany({
        data: keep.map((itemId) => ({ studentId, termId, itemId, checkedById: user.id })),
        skipDuplicates: true,
      }),
    ])
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "ChecklistTick",
      entityId: studentId,
      detail: { ticked: keep.length, of: items.length },
    })
    revalidatePath("/hostel/clearance")
    return ok(
      keep.length === items.length ? "All items checked. The boarder is cleared." : `${keep.length} of ${items.length} items checked.`
    )
  })
}

const itemSchema = z.object({
  name: z.string().min(2, "Name the item").max(120),
  quantity: z.coerce.number().int().min(1).max(100),
  category: z.string().min(2).max(40),
})

export async function createChecklistItem(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("hostel.manage")
    const data = itemSchema.parse({
      name: text(form, "name"),
      quantity: form.get("quantity") || 1,
      category: text(form, "category") ?? "General",
    })
    const last = await prisma.checklistItem.aggregate({ _max: { sortOrder: true } })
    await prisma.checklistItem.create({
      data: {
        ...data,
        description: text(form, "description"),
        isRequired: form.get("isRequired") === "on",
        sortOrder: (last._max.sortOrder ?? 0) + 1,
      },
    })
    revalidatePath("/hostel/checklist")
    return ok(`${data.name} added to the boarder's list.`)
  })
}

export async function toggleChecklistItem(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assertCapability("hostel.manage")
    const item = await prisma.checklistItem.findUniqueOrThrow({ where: { id: String(form.get("id")) } })
    await prisma.checklistItem.update({ where: { id: item.id }, data: { isActive: !item.isActive } })
    revalidatePath("/hostel/checklist")
    return ok(item.isActive ? `${item.name} taken off the list.` : `${item.name} is back on the list.`)
  })
}
