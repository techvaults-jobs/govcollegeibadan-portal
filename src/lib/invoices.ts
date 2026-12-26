import "server-only"
import type { FeeItem, FeeCategory, Student, ClassArm } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { docNumber } from "@/lib/doc-number"
import { invoiceStatusFor } from "@/lib/payments"
import { UserError } from "@/lib/errors"
import { notifyEachFamily, notifyFamilies } from "@/lib/notify"
import { termLabel } from "@/lib/terms"
import { naira } from "@/lib/utils"

/** Does this fee apply to this student? By class level and by boarding status. */
export function feeApplies(
  fee: Pick<FeeItem, "levels" | "audience">,
  student: Pick<Student, "isBoarder"> & { classArm: Pick<ClassArm, "level"> | null }
) {
  if (!student.classArm) return false
  if (fee.levels.length > 0 && !fee.levels.includes(student.classArm.level)) return false
  if (fee.audience === "BOARDERS" && !student.isBoarder) return false
  if (fee.audience === "DAY_STUDENTS" && student.isBoarder) return false
  return true
}

/**
 * Bills every active student (or the ones given) for a term. A student without
 * an invoice gets one with every mandatory fee that applies; a student who
 * already has one gets only the fees added since, so it is safe to run again
 * after the bursar adds a new levy mid-term. Lines are never removed here:
 * money already paid against them must stay explained.
 */
export async function generateInvoices(termId: string, studentIds?: string[]) {
  const [fees, students] = await Promise.all([
    prisma.feeItem.findMany({ where: { termId, isMandatory: true } }),
    prisma.student.findMany({
      where: { status: "ACTIVE", classArmId: { not: null }, ...(studentIds ? { id: { in: studentIds } } : {}) },
      include: { classArm: true, invoices: { where: { termId }, include: { lines: true } } },
    }),
  ])

  const term = await prisma.term.findUniqueOrThrow({ where: { id: termId }, include: { session: true } })
  let created = 0
  let updated = 0
  const newlyBilled: string[] = []
  const rebilled: string[] = []
  for (const student of students) {
    const due = fees.filter((fee) => feeApplies(fee, student))
    if (due.length === 0) continue
    const existing = student.invoices[0]

    if (!existing) {
      const total = due.reduce((sum, fee) => sum + fee.amountKobo, 0)
      await prisma.invoice.create({
        data: {
          number: docNumber("INV"),
          studentId: student.id,
          termId,
          totalKobo: total,
          dueDate: term.feesDueOn,
          lines: {
            create: due.map((fee) => ({ feeItemId: fee.id, description: fee.name, category: fee.category, amountKobo: fee.amountKobo })),
          },
        },
      })
      created++
      newlyBilled.push(student.id)
      continue
    }

    if (existing.status === "CANCELLED") continue
    const billed = new Set(existing.lines.map((line) => line.feeItemId))
    const missing = due.filter((fee) => !billed.has(fee.id))
    if (missing.length === 0) continue
    await prisma.$transaction(async (db) => {
      await db.invoiceLine.createMany({
        data: missing.map((fee) => ({
          invoiceId: existing.id,
          feeItemId: fee.id,
          description: fee.name,
          category: fee.category,
          amountKobo: fee.amountKobo,
        })),
      })
      const invoice = await db.invoice.update({
        where: { id: existing.id },
        data: { totalKobo: { increment: missing.reduce((sum, fee) => sum + fee.amountKobo, 0) } },
      })
      await db.invoice.update({ where: { id: invoice.id }, data: { status: invoiceStatusFor(invoice.totalKobo, invoice.paidKobo) } })
    })
    updated++
    rebilled.push(student.id)
  }

  await notifyEachFamily(newlyBilled, (s) => ({
    title: `${termLabel(term)} fees are ready`,
    message: `${s.firstName}'s bill for ${termLabel(term)} is ready to view and pay.`,
    actionUrl: "/my/fees",
  }))
  await notifyEachFamily(rebilled, (s) => ({
    title: "A new fee was added",
    message: `The school added a fee to ${s.firstName}'s ${termLabel(term)} bill.`,
    actionUrl: "/my/fees",
  }))
  return { created, updated, students: students.length }
}

/** Has this boarder's hostel fee for the term been paid in full? Opens the resumption checklist. */
export async function hostelFeePaid(studentId: string, termId: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { studentId_termId: { studentId, termId } },
    include: { lines: { where: { category: "HOSTEL" } } },
  })
  if (!invoice || invoice.status === "CANCELLED") return false
  if (invoice.status === "PAID") return true
  const hostelDue = invoice.lines.reduce((sum, line) => sum + line.amountKobo, 0)
  // No hostel line means no hostel fee was billed; a full waiver leaves lines summing to zero, which clears.
  if (invoice.lines.length === 0) return false
  // A part payment that already covers the hostel lines clears the boarder for
  // resumption; the rest of the invoice is followed up by the bursar.
  return invoice.paidKobo >= hostelDue
}

/**
 * A line the bursary adds by hand: a discount, scholarship or waiver (stored as
 * a negative amount against the category it reduces, so the hostel gate still
 * sees what is owed for hostel), or an extra charge such as a replacement ID
 * card. Checked after the write, inside the transaction, so two bursary staff
 * working on the same invoice cannot push it below what is already paid.
 */
export async function adjustInvoice(input: {
  invoiceId: string
  kind: "DISCOUNT" | "CHARGE"
  category: FeeCategory
  description: string
  amountKobo: number
  addedById: string
}) {
  if (!Number.isInteger(input.amountKobo) || input.amountKobo <= 0) throw new UserError("Enter an amount above zero.")
  const signed = input.kind === "DISCOUNT" ? -input.amountKobo : input.amountKobo
  return prisma.$transaction(async (tx) => {
    const current = await tx.invoice.findUniqueOrThrow({ where: { id: input.invoiceId } })
    if (current.status === "CANCELLED") throw new UserError("This invoice is cancelled.")
    const line = await tx.invoiceLine.create({
      data: {
        invoiceId: input.invoiceId,
        description: input.description,
        category: input.category,
        amountKobo: signed,
        addedById: input.addedById,
      },
    })
    const invoice = await tx.invoice.update({ where: { id: input.invoiceId }, data: { totalKobo: { increment: signed } } })
    if (input.kind === "DISCOUNT") {
      const inCategory = await tx.invoiceLine.aggregate({
        where: { invoiceId: invoice.id, category: input.category },
        _sum: { amountKobo: true },
      })
      if ((inCategory._sum.amountKobo ?? 0) < 0)
        throw new UserError(`That is more than is billed for ${input.category.toLowerCase().replace(/_/g, " ")} on this invoice.`)
      if (invoice.totalKobo < invoice.paidKobo)
        throw new UserError(
          `The invoice would fall below the ${naira(invoice.paidKobo)} already paid. Discount at most ${naira(current.totalKobo - current.paidKobo)}, or reverse a payment first.`
        )
    }
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: invoiceStatusFor(invoice.totalKobo, invoice.paidKobo) } })
    await notifyFamilies(
      [invoice.studentId],
      {
        title: input.kind === "DISCOUNT" ? `Discount applied: ${naira(input.amountKobo)}` : `Charge added: ${naira(input.amountKobo)}`,
        message: `${input.description}. The invoice total is now ${naira(invoice.totalKobo)}.`,
        actionUrl: "/my/fees",
      },
      tx
    )
    return { line, invoice }
  })
}

/** Removes a line the bursary added by hand. Billed fee lines stay: money paid against them must stay explained. */
export async function removeAdjustment(lineId: string) {
  return prisma.$transaction(async (tx) => {
    const line = await tx.invoiceLine.findUniqueOrThrow({ where: { id: lineId } })
    if (!line.addedById) throw new UserError("Only discounts and charges added by hand can be removed.")
    await tx.invoiceLine.delete({ where: { id: line.id } })
    const invoice = await tx.invoice.update({ where: { id: line.invoiceId }, data: { totalKobo: { decrement: line.amountKobo } } })
    if (invoice.totalKobo < invoice.paidKobo)
      throw new UserError(`Removing it would leave the invoice below the ${naira(invoice.paidKobo)} already paid. Reverse a payment first.`)
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: invoiceStatusFor(invoice.totalKobo, invoice.paidKobo) } })
    return { line, invoice }
  })
}
