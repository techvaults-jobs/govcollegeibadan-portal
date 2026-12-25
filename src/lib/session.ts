import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"
import { cache } from "react"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { can, type Capability } from "@/lib/roles"
import { writeAudit } from "@/lib/audit"
import { UserError as ActionError } from "@/lib/errors"

/**
 * The signed-in person, read fresh from the database once per request. A
 * deactivated account, or a session older than the last password change, is
 * treated as signed out even though its cookie is still valid.
 */
export const getCurrentUser = cache(async () => {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null
  const row = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
      sessionsValidAfter: true,
      staff: { select: { id: true } },
      parent: { select: { id: true } },
      student: { select: { id: true } },
    },
  })
  if (!row || !row.isActive) return null
  if (row.sessionsValidAfter && (!session.issuedAt || session.issuedAt * 1000 < row.sessionsValidAfter.getTime())) return null
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    name: row.name,
    role: row.role,
    mustChangePassword: row.mustChangePassword,
    staffId: row.staff?.id ?? null,
    parentId: row.parent?.id ?? null,
    studentId: row.student?.id ?? null,
  }
})

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>

export async function requireUser() {
  const user = await getCurrentUser()
  if (!user) redirect("/login")
  return user
}

/** For pages: anyone without the capability is sent to their dashboard, and the attempt is recorded. */
export async function requireCapability(capability: Capability) {
  const user = await requireUser()
  if (!can(user.role, capability)) {
    await writeAudit({ userId: user.id, action: "DENIED", entityType: "Page", entityId: capability, success: false })
    redirect("/dashboard?denied=1")
  }
  return user
}

export { UserError as ActionError } from "@/lib/errors"

/** For server actions: throws instead of redirecting, so the form can show why. */
export async function assertCapability(capability: Capability) {
  const user = await getCurrentUser()
  if (!user) throw new ActionError("Your session has ended. Please sign in again.")
  if (!can(user.role, capability)) {
    await writeAudit({ userId: user.id, action: "DENIED", entityType: "Action", entityId: capability, success: false })
    throw new ActionError("You do not have permission to do that.")
  }
  return user
}

/** The students this parent or student may see. Staff get null (meaning: not limited this way). */
export async function familyStudentIds(user: CurrentUser): Promise<string[] | null> {
  if (user.role === "STUDENT") return user.studentId ? [user.studentId] : []
  if (user.role === "PARENT") {
    if (!user.parentId) return []
    const links = await prisma.studentGuardian.findMany({ where: { parentId: user.parentId }, select: { studentId: true } })
    return links.map((l) => l.studentId)
  }
  return null
}

/** May this user see this student's records? Staff with students.view, or the student's own family. */
export async function canSeeStudent(user: CurrentUser, studentId: string) {
  const family = await familyStudentIds(user)
  if (family) return family.includes(studentId)
  return can(user.role, "students.view") || can(user.role, "fees.view")
}
