import "server-only"
import type { FeeItem, Student, ClassArm } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { docNumber } from "@/lib/doc-number"
import { invoiceStatusFor } from "@/lib/payments"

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

  let created = 0
  let updated = 0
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
          lines: {
            create: due.map((fee) => ({ feeItemId: fee.id, description: fee.name, category: fee.category, amountKobo: fee.amountKobo })),
          },
        },
      })
      created++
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
  }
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
  if (hostelDue === 0) return false
  // A part payment that already covers the hostel lines clears the boarder for
  // resumption; the rest of the invoice is followed up by the bursar.
  return invoice.paidKobo >= hostelDue
}
