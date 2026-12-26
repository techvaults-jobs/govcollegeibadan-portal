"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { PHOTO_TYPES, decodePhoto, type PhotoType } from "@/lib/photos"

/** Students' photos are added by those who manage students; staff photos by those who manage staff. */
async function authorise(type: PhotoType, ownerId: string) {
  const user = await assertCapability(type === "STUDENT" ? "students.manage" : "staff.manage")
  const exists =
    type === "STUDENT" ? await prisma.student.count({ where: { id: ownerId } }) : await prisma.staff.count({ where: { id: ownerId } })
  return { user, exists: exists > 0 }
}

function ownerFrom(form: FormData) {
  const type = PHOTO_TYPES[String(form.get("type")) as keyof typeof PHOTO_TYPES]
  return { type, ownerId: String(form.get("ownerId") ?? "") }
}

export async function savePhoto(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { type, ownerId } = ownerFrom(form)
    if (!type) return fail("Unknown photo.")
    const { user, exists } = await authorise(type, ownerId)
    if (!exists) return fail("That person no longer exists.")
    const data = decodePhoto(String(form.get("photo") ?? ""))
    await prisma.photo.upsert({
      where: { ownerType_ownerId: { ownerType: type, ownerId } },
      create: { ownerType: type, ownerId, data },
      update: { data },
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: `Photo:${type}`, entityId: ownerId, detail: { bytes: data.length } })
    revalidatePath("/", "layout")
    return ok("Photo saved.")
  })
}

export async function removePhoto(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { type, ownerId } = ownerFrom(form)
    if (!type) return fail("Unknown photo.")
    const { user } = await authorise(type, ownerId)
    await prisma.photo.deleteMany({ where: { ownerType: type, ownerId } })
    await writeAudit({ userId: user.id, action: "DELETE", entityType: `Photo:${type}`, entityId: ownerId })
    revalidatePath("/", "layout")
    return ok("Photo removed.")
  })
}
