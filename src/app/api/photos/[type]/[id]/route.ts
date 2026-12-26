import { prisma } from "@/lib/prisma"
import { canSeeStudent, getCurrentUser, type CurrentUser } from "@/lib/session"
import { isStaffRole } from "@/lib/roles"
import { PHOTO_TYPES, type PhotoType } from "@/lib/photos"

export const dynamic = "force-dynamic"

/** Students' photos: staff who see students, and the student's own family. Staff photos: staff only. */
async function canViewPhoto(user: CurrentUser, type: PhotoType, ownerId: string) {
  if (type === "STUDENT") return canSeeStudent(user, ownerId)
  return isStaffRole(user.role)
}

/** Serves a passport photo to people allowed to see it. Never cached publicly. */
export async function GET(_: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params
  const ownerType = PHOTO_TYPES[type as keyof typeof PHOTO_TYPES]
  if (!ownerType) return new Response("Not found", { status: 404 })
  const user = await getCurrentUser()
  if (!user) return new Response("Sign in first", { status: 401 })
  if (!(await canViewPhoto(user, ownerType, id))) return new Response("Not found", { status: 404 })
  const photo = await prisma.photo.findUnique({ where: { ownerType_ownerId: { ownerType, ownerId: id } } })
  if (!photo) return new Response("Not found", { status: 404 })
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mime,
      // URLs carry ?v=<updated time>, so a browser may keep one for a day; private keeps shared caches out.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
