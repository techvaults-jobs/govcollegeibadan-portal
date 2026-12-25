import "server-only"
import type { ClassArm, Gender, House } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { parseCsv } from "@/lib/csv"
import { hash, nextAdmissionNo, tempPassword } from "@/lib/accounts"

export const IMPORT_COLUMNS = [
  "admission_no",
  "surname",
  "first_name",
  "other_names",
  "gender",
  "class",
  "house",
  "boarder",
  "date_of_birth",
  "state_of_origin",
  "parent_name",
  "parent_email",
  "parent_phone",
  "relationship",
] as const

export const MAX_IMPORT_ROWS = 1500

export type ImportRow = {
  line: number
  admissionNo?: string
  surname: string
  firstName: string
  otherNames?: string
  gender: Gender
  classArm?: ClassArm
  house?: House
  isBoarder: boolean
  dateOfBirth?: Date
  stateOfOrigin?: string
  parentName?: string
  parentEmail?: string
  parentPhone?: string
  relationship: string
  errors: string[]
}

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "")
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseDate(value: string) {
  if (!value) return undefined
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value)
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value)
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : []
  if (!y) return null
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  return date.getUTCMonth() === Number(m) - 1 ? date : null
}

/**
 * Reads and checks a students CSV. Nothing is written: every row comes back
 * with its problems, so the school fixes the sheet and tries again. Headings
 * are matched loosely ("First Name", "first_name", "FIRST NAME" all work).
 */
export async function checkImport(text: string) {
  const table = parseCsv(text)
  if (table.length < 2) return { rows: [] as ImportRow[], fatal: "The sheet needs a heading row and at least one student." }
  if (table.length - 1 > MAX_IMPORT_ROWS) return { rows: [] as ImportRow[], fatal: `Import at most ${MAX_IMPORT_ROWS} students at a time.` }

  const headings = table[0].map((h) =>
    h
      .toLowerCase()
      .replace(/[^a-z]+/g, "_")
      .replace(/^_|_$/g, "")
  )
  const aliases: Record<string, string> = {
    last_name: "surname",
    firstname: "first_name",
    admission_number: "admission_no",
    dob: "date_of_birth",
    email: "parent_email",
    phone: "parent_phone",
  }
  const index = (col: string) => headings.findIndex((h) => h === col || aliases[h] === col)
  const missing = ["surname", "first_name", "class"].filter((c) => index(c) < 0)
  if (missing.length)
    return {
      rows: [] as ImportRow[],
      fatal: `The sheet is missing these columns: ${missing.join(", ")}. Download the template to see the layout.`,
    }

  const [arms, houses] = await Promise.all([prisma.classArm.findMany(), prisma.house.findMany()])
  const armBy = new Map(arms.map((a) => [squash(a.name), a]))
  const houseBy = new Map(houses.map((h) => [squash(h.name), h]))
  const get = (row: string[], col: string) => {
    const i = index(col)
    return i >= 0 ? (row[i] ?? "").trim() : ""
  }

  const rows: ImportRow[] = table.slice(1).map((cells, i) => {
    const errors: string[] = []
    const surname = get(cells, "surname")
    const firstName = get(cells, "first_name")
    if (!surname) errors.push("surname is empty")
    if (!firstName) errors.push("first name is empty")
    const classText = get(cells, "class")
    const classArm = armBy.get(squash(classText))
    if (!classArm) errors.push(classText ? `no class called "${classText}"` : "class is empty")
    const houseText = get(cells, "house")
    const house = houseText ? houseBy.get(squash(houseText).replace(/HOUSE$/, "")) : undefined
    if (houseText && !house) errors.push(`no house called "${houseText}"`)
    const genderText = get(cells, "gender").toUpperCase()
    const gender: Gender = genderText.startsWith("F") ? "FEMALE" : "MALE"
    const boarderText = get(cells, "boarder").toLowerCase()
    const isBoarder = boarderText === "" ? true : ["yes", "y", "true", "1", "boarder"].includes(boarderText)
    const dob = parseDate(get(cells, "date_of_birth"))
    if (dob === null) errors.push("date of birth should look like 2014-03-21 or 21/03/2014")
    const parentEmail = get(cells, "parent_email").toLowerCase() || undefined
    if (parentEmail && !EMAIL.test(parentEmail)) errors.push(`"${parentEmail}" is not a valid email`)
    return {
      line: i + 2,
      admissionNo: get(cells, "admission_no").toUpperCase() || undefined,
      surname,
      firstName,
      otherNames: get(cells, "other_names") || undefined,
      gender,
      classArm,
      house,
      isBoarder,
      dateOfBirth: dob ?? undefined,
      stateOfOrigin: get(cells, "state_of_origin") || undefined,
      parentName: get(cells, "parent_name") || undefined,
      parentEmail,
      parentPhone: get(cells, "parent_phone") || undefined,
      relationship: get(cells, "relationship") || "Parent",
      errors,
    }
  })

  // Admission numbers must be new, and not repeated within the sheet.
  const given = rows.map((r) => r.admissionNo).filter((n): n is string => !!n)
  const taken = new Set(
    (await prisma.student.findMany({ where: { admissionNo: { in: given } }, select: { admissionNo: true } })).map((s) => s.admissionNo)
  )
  const seen = new Map<string, number>()
  for (const row of rows) {
    if (!row.admissionNo) continue
    if (taken.has(row.admissionNo)) row.errors.push(`admission no. ${row.admissionNo} already exists`)
    if (seen.has(row.admissionNo)) row.errors.push(`admission no. repeated (also on line ${seen.get(row.admissionNo)})`)
    seen.set(row.admissionNo, row.line)
  }

  // A parent email must be a parent login already, or come with a name to create one.
  const emails = [...new Set(rows.map((r) => r.parentEmail).filter((e): e is string => !!e))]
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, include: { parent: true } })
  const named = new Set(rows.filter((r) => r.parentEmail && r.parentName).map((r) => r.parentEmail))
  for (const row of rows) {
    if (!row.parentEmail) continue
    const existing = users.find((u) => u.email === row.parentEmail)
    if (existing && !existing.parent) row.errors.push(`${row.parentEmail} belongs to a staff login`)
    if (!existing && !named.has(row.parentEmail)) row.errors.push("a new parent needs parent_name")
  }
  return { rows, fatal: null }
}

export type Credential = { kind: "Student" | "Parent"; name: string; login: string; password: string; student: string }

/** Writes a checked sheet. Each student (with their login and parent link) is saved in its own transaction. */
export async function runImport(rows: ImportRow[]) {
  const credentials: Credential[] = []
  const parentIds = new Map<string, string>()
  for (const row of rows) {
    // Each student is saved before the next number is read, so numbers never collide.
    const admissionNo = row.admissionNo ?? (await nextAdmissionNo())
    const studentPassword = tempPassword()
    await prisma.$transaction(async (tx) => {
      let parentId: string | undefined
      if (row.parentEmail) {
        parentId = parentIds.get(row.parentEmail)
        if (!parentId) {
          const existing = await tx.user.findUnique({ where: { email: row.parentEmail }, include: { parent: true } })
          if (existing?.parent) parentId = existing.parent.id
          else {
            const password = tempPassword()
            const created = await tx.user.create({
              data: {
                email: row.parentEmail,
                name: row.parentName!,
                phone: row.parentPhone,
                role: "PARENT",
                password: await hash(password),
                mustChangePassword: true,
                parent: { create: {} },
              },
              include: { parent: true },
            })
            parentId = created.parent!.id
            credentials.push({
              kind: "Parent",
              name: row.parentName!,
              login: row.parentEmail,
              password,
              student: `${row.firstName} ${row.surname}`,
            })
          }
          parentIds.set(row.parentEmail, parentId)
        }
      }
      const login = await tx.user.create({
        data: {
          username: admissionNo.toLowerCase(),
          name: `${row.firstName} ${row.surname}`,
          role: "STUDENT",
          password: await hash(studentPassword),
          mustChangePassword: true,
        },
      })
      await tx.student.create({
        data: {
          admissionNo,
          userId: login.id,
          firstName: row.firstName,
          lastName: row.surname,
          otherNames: row.otherNames,
          gender: row.gender,
          classArmId: row.classArm!.id,
          houseId: row.house?.id,
          isBoarder: row.isBoarder,
          dateOfBirth: row.dateOfBirth,
          stateOfOrigin: row.stateOfOrigin,
          ...(parentId ? { guardians: { create: { parentId, relationship: row.relationship, isPrimary: true } } } : {}),
        },
      })
    })
    credentials.push({
      kind: "Student",
      name: `${row.firstName} ${row.surname}`,
      login: admissionNo.toLowerCase(),
      password: studentPassword,
      student: admissionNo,
    })
  }
  return credentials
}
