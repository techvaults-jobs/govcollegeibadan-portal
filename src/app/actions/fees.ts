"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import type { ClassLevel } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError, canSeeStudent, getCurrentUser } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { toKobo, naira, formatDate, schoolDay } from "@/lib/utils"
import { notifyFamilies } from "@/lib/notify"
import { writeAudit } from "@/lib/audit"
import { adjustInvoice, generateInvoices, removeAdjustment } from "@/lib/invoices"
import { recordOfflinePayment, reversePayment } from "@/lib/payments"
import { startCheckout } from "@/lib/checkout"

const LEVELS: ClassLevel[] = ["JSS1", "JSS2", "JSS3", "SSS1", "SSS2", "SSS3"]

const feeSchema = z.object({
  termId: z.string().min(1, "Choose a term"),
  name: z.string().min(2, "Give the fee a name").max(80),
  category: z.enum([
    "TUITION",
    "HOSTEL",
    "PTA_LEVY",
    "DEVELOPMENT_LEVY",
    "EXAMINATION",
    "SPORTS",
    "ICT",
    "MEDICAL",
    "UNIFORM",
    "BOOKS",
    "OTHER",
  ]),
  audience: z.enum(["ALL", "BOARDERS", "DAY_STUDENTS"]),
})

export async function createFeeItem(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const data = feeSchema.parse({
      termId: form.get("termId"),
      name: text(form, "name"),
      category: form.get("category"),
      audience: form.get("audience"),
    })
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo) return fail("Enter the amount in naira, e.g. 150000")
    const levels = form
      .getAll("levels")
      .map(String)
      .filter((l): l is ClassLevel => LEVELS.includes(l as ClassLevel))
    const fee = await prisma.feeItem.create({
      data: { ...data, amountKobo, levels, isMandatory: form.getAll("isMandatory").includes("on"), description: text(form, "description") },
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "FeeItem", entityId: fee.id, detail: { name: fee.name, amountKobo } })
    revalidatePath("/fees")
    return ok(`${fee.name} (${naira(amountKobo)}) added. Run "Bill students" to add it to invoices.`)
  })
}

export async function deleteFeeItem(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const id = String(form.get("id"))
    const used = await prisma.invoiceLine.count({ where: { feeItemId: id } })
    if (used > 0) return fail(`This fee is already on ${used} invoice(s). Cancel or adjust those invoices instead.`)
    const fee = await prisma.feeItem.delete({ where: { id } })
    await writeAudit({ userId: user.id, action: "DELETE", entityType: "FeeItem", entityId: id, detail: { name: fee.name } })
    revalidatePath("/fees")
    return ok(`${fee.name} removed.`)
  })
}

export async function billStudents(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const termId = String(form.get("termId"))
    const result = await generateInvoices(termId)
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Invoice", entityId: termId, detail: result })
    revalidatePath("/fees")
    revalidatePath("/fees/invoices")
    return ok(`${result.created} new invoices, ${result.updated} updated with new fees.`)
  })
}

export async function recordPayment(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("payments.record")
    const invoiceId = String(form.get("invoiceId"))
    const channel = z.enum(["BANK_TRANSFER", "CASH", "POS"]).parse(form.get("channel"))
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo) return fail("Enter the amount received")
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } })
    if (invoice.status === "CANCELLED") return fail("This invoice is cancelled.")
    const outstanding = invoice.totalKobo - invoice.paidKobo
    if (amountKobo > outstanding) return fail(`That is more than the ${naira(outstanding)} still owed.`)
    const paidAtText = text(form, "paidAt")
    const payment = await recordOfflinePayment({
      purpose: "INVOICE",
      channel,
      amountKobo,
      invoiceId,
      note: text(form, "note"),
      payerName: text(form, "payerName"),
      recordedById: user.id,
      paidAt: paidAtText ? new Date(paidAtText) : undefined,
    })
    revalidatePath(`/fees/invoices/${invoiceId}`)
    revalidatePath("/fees/payments")
    return ok(`${naira(amountKobo)} recorded. Receipt ${payment.reference}.`)
  })
}

export async function cancelInvoice(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const id = String(form.get("id"))
    const cancelled = await prisma.invoice.updateMany({
      where: { id, paidKobo: 0, status: { not: "CANCELLED" } },
      data: { status: "CANCELLED" },
    })
    if (cancelled.count === 0) return fail("Only an invoice with nothing paid on it can be cancelled.")
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Invoice", entityId: id, detail: "cancelled" })
    revalidatePath(`/fees/invoices/${id}`)
    return ok("Invoice cancelled.")
  })
}

const adjustmentSchema = z.object({
  invoiceId: z.string().min(1),
  kind: z.enum(["DISCOUNT", "CHARGE"]),
  category: feeSchema.shape.category,
  description: z.string().min(3, "Say what it is for, e.g. Staff child: 50% tuition").max(120),
})

/** Discount, scholarship, waiver or extra charge on one invoice. */
export async function addInvoiceAdjustment(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const data = adjustmentSchema.parse({
      invoiceId: form.get("invoiceId"),
      kind: form.get("kind"),
      category: form.get("category"),
      description: text(form, "description"),
    })
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo) return fail("Enter the amount in naira.")
    const { line, invoice } = await adjustInvoice({ ...data, amountKobo, addedById: user.id })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Invoice",
      entityId: invoice.number,
      detail: { adjustment: data.kind, category: data.category, amountKobo: line.amountKobo, description: data.description },
    })
    revalidatePath(`/fees/invoices/${invoice.id}`)
    return ok(`${data.kind === "DISCOUNT" ? "Discount" : "Charge"} of ${naira(amountKobo)} added. New total ${naira(invoice.totalKobo)}.`)
  })
}

export async function deleteInvoiceAdjustment(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const { line, invoice } = await removeAdjustment(String(form.get("lineId")))
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Invoice",
      entityId: invoice.number,
      detail: { removedAdjustment: line.description, amountKobo: line.amountKobo },
    })
    revalidatePath(`/fees/invoices/${invoice.id}`)
    return ok(`Removed. New total ${naira(invoice.totalKobo)}.`)
  })
}

/** A payment plan: this invoice gets its own due date, or goes back to the term's. */
export async function setInvoiceDueDate(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("fees.manage")
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: String(form.get("invoiceId")) }, include: { term: true } })
    if (invoice.status === "CANCELLED") return fail("This invoice is cancelled.")
    const reset = form.get("reset") === "1"
    const dueText = text(form, "dueDate")
    const dueDate = reset ? invoice.term.feesDueOn : dueText ? schoolDay(dueText) : null
    if (!reset && !dueDate) return fail("Choose the date the family agreed to pay by.")
    const note = reset ? null : (text(form, "dueNote") ?? "Payment plan agreed with the bursary").slice(0, 160)
    await prisma.invoice.update({ where: { id: invoice.id }, data: { dueDate, dueNote: note } })
    if (!reset && dueDate)
      await notifyFamilies([invoice.studentId], {
        title: "Payment plan agreed",
        message: `The balance on invoice ${invoice.number} is now due by ${formatDate(dueDate)}. ${note}.`,
        actionUrl: "/my/fees",
      })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Invoice",
      entityId: invoice.number,
      detail: { dueDate, dueNote: note },
    })
    revalidatePath(`/fees/invoices/${invoice.id}`)
    return ok(reset ? "Back to the term's due date." : `Due date set to ${formatDate(dueDate)}.`)
  })
}

export async function reversePaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("payments.reverse")
    const reason = text(form, "reason")
    if (!reason || reason.length < 5) return fail("Give the reason, e.g. Transfer bounced, or Keyed against the wrong student.")
    const payment = await reversePayment({ paymentId: String(form.get("paymentId")), reason: reason.slice(0, 200), reversedById: user.id })
    revalidatePath(`/receipts/${payment.reference}`)
    revalidatePath("/fees/payments")
    if (payment.invoiceId) revalidatePath(`/fees/invoices/${payment.invoiceId}`)
    return ok(`Payment ${payment.reference} (${naira(payment.amountKobo)}) reversed.`)
  })
}

/** The smallest part payment a parent may make online, so fees are not paid ₦500 at a time. */
const MIN_PART_PAYMENT_KOBO = 1_000_000

/**
 * A parent (or student) starts paying an invoice online. The payment is written
 * PENDING first, so the reference exists before Paystack ever calls back.
 */
export async function payInvoiceOnline(_: ActionState, form: FormData): Promise<ActionState> {
  let checkoutUrl: string | null = null
  const state = await runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: String(form.get("invoiceId")) }, include: { student: true } })
    if (!(await canSeeStudent(user, invoice.studentId))) throw new ActionError("You cannot pay for this student.")
    if (invoice.status === "CANCELLED" || invoice.status === "PAID") return fail("There is nothing left to pay on this invoice.")

    const outstanding = invoice.totalKobo - invoice.paidKobo
    const amountKobo = form.get("amount") ? toKobo(form.get("amount")) : outstanding
    if (!amountKobo || amountKobo <= 0) return fail("Enter a valid amount.")
    if (amountKobo > outstanding) return fail(`You only owe ${naira(outstanding)}.`)
    if (amountKobo < outstanding && amountKobo < MIN_PART_PAYMENT_KOBO)
      return fail(`A part payment must be at least ${naira(MIN_PART_PAYMENT_KOBO)}.`)

    checkoutUrl = await startCheckout({
      user,
      purpose: "INVOICE",
      amountKobo,
      link: { invoiceId: invoice.id },
      label: `School fees for ${invoice.student.firstName} ${invoice.student.lastName} (${invoice.number})`,
    })
    return ok("Taking you to Paystack…")
  })
  if (checkoutUrl) redirect(checkoutUrl)
  return state
}
