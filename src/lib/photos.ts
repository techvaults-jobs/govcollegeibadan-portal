import "server-only"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/errors"

export const PHOTO_TYPES = { student: "STUDENT", staff: "STAFF" } as const
export type PhotoType = (typeof PHOTO_TYPES)[keyof typeof PHOTO_TYPES]

/** The browser sends a small JPEG; anything else, or anything large, is refused. */
const MAX_BYTES = 250_000

export function decodePhoto(dataUrl: string) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!match) throw new UserError("Choose a photo (JPEG or PNG from the camera or gallery).")
  const bytes = Buffer.from(match[1], "base64")
  // Every JPEG starts FF D8 FF; this keeps other files from being stored as photos.
  if (bytes.length < 1000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new UserError("That file is not a photo.")
  if (bytes.length > MAX_BYTES) throw new UserError("The photo is too large. Try again; it is resized before upload.")
  return bytes
}

/** When each owner's photo last changed, for cache-busting image URLs; owners without one are absent. */
export async function photoVersions(type: PhotoType, ownerIds: string[]) {
  if (ownerIds.length === 0) return new Map<string, number>()
  const rows = await prisma.photo.findMany({
    where: { ownerType: type, ownerId: { in: ownerIds } },
    select: { ownerId: true, updatedAt: true },
  })
  return new Map(rows.map((r) => [r.ownerId, r.updatedAt.getTime()]))
}

export const photoUrl = (type: PhotoType, ownerId: string, version: number) => `/api/photos/${type.toLowerCase()}/${ownerId}?v=${version}`
