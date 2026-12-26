import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { prisma } from "@/lib/prisma"

type Db = PrismaClient | Prisma.TransactionClient

export type Notice = { title: string; message: string; actionUrl?: string }

/** The logins that should hear about these students: each student's own and every linked parent's. */
export async function familyUserIds(studentIds: string[], db: Db = prisma) {
  if (studentIds.length === 0) return []
  const students = await db.student.findMany({
    where: { id: { in: studentIds } },
    select: { userId: true, guardians: { select: { parent: { select: { userId: true } } } } },
  })
  const ids = students.flatMap((s) => [s.userId, ...s.guardians.map((g) => g.parent.userId)])
  return [...new Set(ids.filter((id): id is string => Boolean(id)))]
}

/**
 * In-portal notifications (the bell). Pass the transaction client when the
 * event happens inside one, so a notice is never sent for work that rolled back.
 */
export async function notifyUsers(userIds: string[], notice: Notice, db: Db = prisma) {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return 0
  await db.notification.createMany({ data: unique.map((userId) => ({ userId, ...notice })) })
  return unique.length
}

export async function notifyFamilies(studentIds: string[], notice: Notice, db: Db = prisma) {
  await notifyUsers(await familyUserIds(studentIds, db), notice, db)
}

/** Each student's family gets its own notice naming the child, in one write for a whole class or school. */
export async function notifyEachFamily(
  studentIds: string[],
  build: (student: { id: string; firstName: string }) => Notice,
  db: Db = prisma
) {
  if (studentIds.length === 0) return 0
  const students = await db.student.findMany({
    where: { id: { in: studentIds } },
    select: { id: true, firstName: true, userId: true, guardians: { select: { parent: { select: { userId: true } } } } },
  })
  const data = students.flatMap((student) => {
    const notice = build(student)
    const ids = new Set([student.userId, ...student.guardians.map((g) => g.parent.userId)].filter((id): id is string => Boolean(id)))
    return [...ids].map((userId) => ({ userId, ...notice }))
  })
  if (data.length) await db.notification.createMany({ data })
  return data.length
}
