import "server-only"
import type { Gender } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/errors"
import { hash, nextAdmissionNo, tempPassword } from "@/lib/accounts"

export type EnrolInput = {
  firstName: string
  lastName: string
  otherNames?: string | null
  gender: Gender
  classArmId: string
  houseId?: string | null
  isBoarder: boolean
  dateOfBirth?: Date | null
  stateOfOrigin?: string | null
  admissionNo?: string | null
  /** A parent's email links an existing parent login, or (with a name) creates one. */
  parent?: { email?: string | null; name?: string | null; phone?: string | null; relationship?: string | null }
}

/**
 * Creates a student with their own login and, when given, links or creates the
 * parent's login, all in one transaction. Returns the temporary passwords so
 * they can be handed over once.
 */
export async function enrolStudent(input: EnrolInput) {
  const admissionNo = (input.admissionNo ?? (await nextAdmissionNo())).toUpperCase()
  const email = input.parent?.email?.trim().toLowerCase() || null
  const studentPassword = tempPassword()
  let parentPassword: string | null = null
  let parentId: string | null = null

  if (email) {
    const parentUser = await prisma.user.findUnique({ where: { email }, include: { parent: true } })
    if (parentUser?.parent) parentId = parentUser.parent.id
    else if (parentUser) throw new UserError(`${email} belongs to a staff login, not a parent.`)
    else if (!input.parent?.name) throw new UserError("No parent with that email yet. Fill in the parent's name to create their login.")
  }

  const student = await prisma.$transaction(async (tx) => {
    if (!parentId && email && input.parent?.name) {
      parentPassword = tempPassword()
      const parentUser = await tx.user.create({
        data: {
          email,
          name: input.parent.name,
          phone: input.parent.phone ?? null,
          role: "PARENT",
          password: await hash(parentPassword),
          mustChangePassword: true,
          parent: { create: {} },
        },
        include: { parent: true },
      })
      parentId = parentUser.parent!.id
    }
    const login = await tx.user.create({
      data: {
        username: admissionNo.toLowerCase(),
        name: `${input.firstName} ${input.lastName}`,
        role: "STUDENT",
        password: await hash(studentPassword),
        mustChangePassword: true,
      },
    })
    return tx.student.create({
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        otherNames: input.otherNames ?? null,
        gender: input.gender,
        classArmId: input.classArmId,
        houseId: input.houseId || null,
        admissionNo,
        userId: login.id,
        isBoarder: input.isBoarder,
        dateOfBirth: input.dateOfBirth ?? null,
        stateOfOrigin: input.stateOfOrigin ?? null,
        ...(parentId ? { guardians: { create: { parentId, relationship: input.parent?.relationship ?? "Parent", isPrimary: true } } } : {}),
      },
    })
  })

  const lines = [
    `${input.firstName} ${input.lastName} admitted as ${admissionNo}.`,
    `Student login: ${admissionNo.toLowerCase()} / ${studentPassword}`,
  ]
  if (parentPassword) lines.push(`Parent login: ${email} / ${parentPassword}`)
  else if (parentId) lines.push(`Linked to existing parent ${email}.`)
  return { student, admissionNo, summary: lines.join("\n") }
}
