import "server-only"
import type { ClassLevel, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/errors"
import { can } from "@/lib/roles"
import type { CurrentUser } from "@/lib/session"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { familyUserIds, notifyEachFamily, notifyUsers } from "@/lib/notify"
import { CLASS_LEVELS, levelLabel } from "@/lib/options"
import { formatDate, lagosToday, naira, schoolDay } from "@/lib/utils"

/** Words in a message replaced for each child: a reminder can name the child and what is owed. */
export const PLACEHOLDERS = ["{child}", "{balance}", "{due}"] as const

export type AudienceOption = { value: string; label: string; group: string }

/** The groups this person may message. Teachers: only the families of their form classes. */
export async function audienceOptions(user: CurrentUser): Promise<AudienceOption[]> {
  const everyone = user.role !== "TEACHER"
  const [arms, houses] = await Promise.all([
    prisma.classArm.findMany({
      where: everyone ? {} : { formTeacherId: user.staffId ?? "__none__" },
      orderBy: [{ level: "asc" }, { arm: "asc" }],
    }),
    everyone ? prisma.house.findMany({ orderBy: { name: "asc" } }) : [],
  ])
  const options: AudienceOption[] = []
  if (everyone) {
    options.push(
      { value: "ALL_FAMILIES", label: "All families", group: "Families" },
      { value: "BOARDERS", label: "Families of boarders", group: "Families" },
      { value: "DAY", label: "Families of day students", group: "Families" },
      { value: "DEBTORS", label: "Families owing this term's fees", group: "Fees" },
      { value: "OVERDUE", label: "Families past the fee due date", group: "Fees" }
    )
    if (can(user.role, "staff.manage")) options.push({ value: "STAFF", label: "All staff", group: "Staff" })
    for (const level of CLASS_LEVELS) options.push({ value: `LEVEL:${level}`, label: `${levelLabel(level)} families`, group: "Year group" })
    for (const house of houses) options.push({ value: `HOUSE:${house.id}`, label: `${house.name} House families`, group: "House" })
  }
  for (const arm of arms) options.push({ value: `CLASS:${arm.id}`, label: `Parents of ${arm.name}`, group: "Class" })
  return options
}

/** Who a group is, as students (whose families get it) or staff logins, with a label for the record. */
async function resolve(audience: string) {
  const [kind, id] = audience.split(":")
  const active: Prisma.StudentWhereInput = { status: "ACTIVE" }
  const term = await getCurrentTerm()
  const students = (where: Prisma.StudentWhereInput) =>
    prisma.student.findMany({ where: { ...active, ...where }, select: { id: true } }).then((r) => r.map((s) => s.id))
  const owing = async (overdueOnly: boolean) => {
    if (!term) throw new UserError("There is no current term, so no fees are owed yet.")
    const today = schoolDay(lagosToday())!
    const invoices = await prisma.invoice.findMany({
      where: {
        termId: term.id,
        status: { in: ["UNPAID", "PART_PAID"] },
        student: active,
        ...(overdueOnly ? { dueDate: { lt: today } } : {}),
      },
      select: { studentId: true },
    })
    return invoices.map((i) => i.studentId)
  }
  switch (kind) {
    case "ALL_FAMILIES":
      return { studentIds: await students({}), label: "All families" }
    case "BOARDERS":
      return { studentIds: await students({ isBoarder: true }), label: "Families of boarders" }
    case "DAY":
      return { studentIds: await students({ isBoarder: false }), label: "Families of day students" }
    case "DEBTORS":
      return { studentIds: await owing(false), label: `Families owing ${term ? termLabel(term) : ""} fees` }
    case "OVERDUE":
      return { studentIds: await owing(true), label: "Families past the fee due date" }
    case "LEVEL":
      if (!CLASS_LEVELS.includes(id as ClassLevel)) break
      return { studentIds: await students({ classArm: { level: id as ClassLevel } }), label: `${levelLabel(id)} families` }
    case "HOUSE": {
      const house = await prisma.house.findUnique({ where: { id } })
      if (!house) break
      return { studentIds: await students({ houseId: id }), label: `${house.name} House families` }
    }
    case "CLASS": {
      const arm = await prisma.classArm.findUnique({ where: { id } })
      if (!arm) break
      return { studentIds: await students({ classArmId: id }), label: `Parents of ${arm.name}` }
    }
    case "STAFF": {
      const staff = await prisma.user.findMany({ where: { isActive: true, role: { notIn: ["PARENT", "STUDENT"] } }, select: { id: true } })
      return { staffUserIds: staff.map((u) => u.id), label: "All staff" }
    }
  }
  throw new UserError("Choose who the message is for.")
}

/**
 * Sends a message as notifications. With a placeholder, each child's family
 * gets its own copy ("{child} owes {balance}"); without one, each person gets
 * it once however many children they have.
 */
export async function sendMessage(user: CurrentUser, input: { audience: string; title: string; body: string }) {
  const allowed = await audienceOptions(user)
  if (!allowed.some((o) => o.value === input.audience)) throw new UserError("You cannot message that group.")
  const group = await resolve(input.audience)

  let recipients = 0
  if (group.staffUserIds) {
    recipients = await notifyUsers(group.staffUserIds, { title: input.title, message: input.body })
  } else if (PLACEHOLDERS.some((p) => input.title.includes(p) || input.body.includes(p))) {
    const term = await getCurrentTerm()
    const invoices = term
      ? await prisma.invoice.findMany({ where: { termId: term.id, studentId: { in: group.studentIds }, status: { not: "CANCELLED" } } })
      : []
    const fill = (text: string, s: { id: string; firstName: string }) => {
      const invoice = invoices.find((i) => i.studentId === s.id)
      return text
        .replaceAll("{child}", s.firstName)
        .replaceAll("{balance}", naira(invoice ? invoice.totalKobo - invoice.paidKobo : 0))
        .replaceAll("{due}", invoice?.dueDate ? formatDate(invoice.dueDate) : "as soon as possible")
    }
    recipients = await notifyEachFamily(group.studentIds, (s) => ({
      title: fill(input.title, s),
      message: fill(input.body, s),
      actionUrl: input.body.includes("{balance}") || input.title.includes("{balance}") ? "/my/fees" : undefined,
    }))
  } else {
    recipients = await notifyUsers(await familyUserIds(group.studentIds), { title: input.title, message: input.body })
  }
  if (recipients === 0) throw new UserError("No one is in that group, so nothing was sent.")

  const message = await prisma.message.create({
    data: { title: input.title, body: input.body, audience: input.audience, audienceLabel: group.label, recipients, sentById: user.id },
  })
  return message
}
