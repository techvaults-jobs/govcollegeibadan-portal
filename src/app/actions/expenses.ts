"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ActionError, assertCapability, getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { docNumber } from "@/lib/doc-number"
import { notifyUsers } from "@/lib/notify"
import { getCurrentTerm } from "@/lib/terms"
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, PETTY_CASH_KOBO } from "@/lib/options"
import { lagosToday, naira, schoolDay, toKobo } from "@/lib/utils"

const schema = z.object({
  category: z.enum(EXPENSE_CATEGORIES, { message: "Choose a category." }),
  description: z.string().min(5, "Say what the money is for.").max(300),
  payee: z.string().min(2, "Who is being paid?").max(120),
})

const usersWith = async (roles: ("PRINCIPAL" | "BURSAR")[]) =>
  (await prisma.user.findMany({ where: { isActive: true, role: { in: roles } }, select: { id: true } })).map((u) => u.id)

export async function requestExpense(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("expenses.request")
    const data = schema.parse({ category: text(form, "category"), description: text(form, "description"), payee: text(form, "payee") })
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo) return fail("Enter the amount in naira.")
    if (amountKobo > 100_000_000_00) return fail("That amount looks too large. Check it.")
    const term = await getCurrentTerm()
    // The bursar's small spends are petty cash: approved at once. Everything else waits for the principal.
    const petty = user.role === "BURSAR" && amountKobo < PETTY_CASH_KOBO
    const expense = await prisma.expense.create({
      data: {
        ...data,
        amountKobo,
        number: docNumber("EXP"),
        termId: term?.id ?? null,
        requestedById: user.id,
        ...(petty ? { status: "APPROVED", approvedById: user.id, decisionNote: "Petty cash" } : {}),
      },
    })
    if (!petty)
      await notifyUsers(
        (await usersWith(["PRINCIPAL"])).filter((id) => id !== user.id),
        {
          title: `Spending to approve: ${naira(amountKobo)}`,
          message: `${user.name}: ${data.description} (${data.category}), to ${data.payee}.`,
          actionUrl: "/expenses",
        }
      )
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Expense",
      entityId: expense.number,
      detail: { amountKobo, category: data.category, petty },
    })
    revalidatePath("/expenses")
    return ok(
      petty
        ? `${naira(amountKobo)} recorded as petty cash; mark it paid when it goes out.`
        : `Request ${expense.number} for ${naira(amountKobo)} sent to the principal.`
    )
  })
}

export async function decideExpense(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("expenses.approve")
    const approve = form.get("decision") === "approve"
    const note = text(form, "note")?.slice(0, 200)
    if (!approve && !note) return fail("Give a reason for rejecting.")
    const id = String(form.get("expenseId"))
    const expense = await prisma.expense.findUniqueOrThrow({ where: { id } })
    if (expense.requestedById === user.id && user.role !== "SUPER_ADMIN") return fail("Another approver must decide your own request.")
    const done = await prisma.expense.updateMany({
      where: { id, status: "REQUESTED" },
      data: { status: approve ? "APPROVED" : "REJECTED", approvedById: user.id, decisionNote: note },
    })
    if (done.count === 0) return fail("This request has already been decided.")
    await notifyUsers([expense.requestedById], {
      title: approve ? `Approved: ${naira(expense.amountKobo)}` : `Not approved: ${naira(expense.amountKobo)}`,
      message: `${expense.description}.${note ? ` ${note}` : ""}`,
      actionUrl: "/expenses",
    })
    if (approve)
      await notifyUsers(
        (await usersWith(["BURSAR"])).filter((uid) => uid !== expense.requestedById),
        {
          title: `To pay: ${naira(expense.amountKobo)}`,
          message: `${expense.description}, to ${expense.payee}. Approved by ${user.name}.`,
          actionUrl: "/expenses",
        }
      )
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Expense", entityId: expense.number, detail: { approve, note } })
    revalidatePath("/expenses")
    return ok(approve ? "Approved. The bursar has been told." : "Rejected.")
  })
}

export async function payExpense(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("expenses.pay")
    const method = z.enum(PAYMENT_METHODS).parse(text(form, "method"))
    const paidOn = schoolDay(text(form, "paidOn")) ?? schoolDay(lagosToday())!
    if (paidOn > schoolDay(lagosToday())!) return fail("The payment date cannot be in the future.")
    const id = String(form.get("expenseId"))
    const done = await prisma.expense.updateMany({
      where: { id, status: "APPROVED" },
      data: { status: "PAID", paidById: user.id, paidOn, method, reference: text(form, "reference")?.slice(0, 80) ?? null },
    })
    if (done.count === 0) return fail("Only approved spending can be marked paid, and only once.")
    const expense = await prisma.expense.findUniqueOrThrow({ where: { id } })
    if (expense.requestedById !== user.id)
      await notifyUsers([expense.requestedById], {
        title: `Paid: ${naira(expense.amountKobo)}`,
        message: `${expense.description}, to ${expense.payee} (${method.toLowerCase()}).`,
        actionUrl: "/expenses",
      })
    await writeAudit({
      userId: user.id,
      action: "PAYMENT",
      entityType: "Expense",
      entityId: expense.number,
      detail: { amountKobo: expense.amountKobo, method },
    })
    revalidatePath("/expenses")
    return ok(`${naira(expense.amountKobo)} marked paid.`)
  })
}

/** The requester withdraws a request not yet decided. */
export async function withdrawExpense(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const expense = await prisma.expense.findUniqueOrThrow({ where: { id: String(form.get("expenseId")) } })
    if (expense.requestedById !== user.id && !can(user.role, "expenses.approve")) throw new ActionError("This is not your request.")
    const done = await prisma.expense.updateMany({
      where: { id: expense.id, status: "REQUESTED" },
      data: { status: "REJECTED", decisionNote: "Withdrawn" },
    })
    if (done.count === 0) return fail("Only a request not yet decided can be withdrawn.")
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Expense", entityId: expense.number, detail: "withdrawn" })
    revalidatePath("/expenses")
    return ok("Request withdrawn.")
  })
}
