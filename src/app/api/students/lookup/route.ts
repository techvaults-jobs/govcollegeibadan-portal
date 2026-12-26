import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName } from "@/lib/utils"

export const dynamic = "force-dynamic"

/** Active students by name or admission number, for pickers on staff forms. */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  // The gate (visitors' book) and the library may look a student up without seeing student records.
  if (!user || !(can(user.role, "students.view") || can(user.role, "visitors.manage") || can(user.role, "library.manage")))
    return Response.json({ items: [] }, { status: 403 })
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60)
  if (q.length < 2) return Response.json({ items: [] })
  const words = q.split(/\s+/)
  const students = await prisma.student.findMany({
    where: {
      status: "ACTIVE",
      AND: words.map((w) => ({
        OR: [
          { firstName: { contains: w, mode: "insensitive" as const } },
          { lastName: { contains: w, mode: "insensitive" as const } },
          { admissionNo: { contains: w, mode: "insensitive" as const } },
        ],
      })),
    },
    include: { classArm: true, house: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 8,
  })
  return Response.json({
    items: students.map((s) => ({
      id: s.id,
      name: fullName(s),
      detail: [s.admissionNo, s.classArm?.name, s.house?.name, s.isBoarder ? "Boarder" : "Day"].filter(Boolean).join(" · "),
    })),
  })
}
