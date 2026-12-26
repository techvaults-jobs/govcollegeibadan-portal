"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { notifyEachFamily } from "@/lib/notify"
import { issueBook, LOAN_DAYS } from "@/lib/library"
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"

const bookSchema = z.object({
  title: z.string().min(2, "Give the title.").max(150),
  author: z.string().max(100).optional(),
  isbn: z
    .string()
    .regex(/^[0-9Xx-]{10,17}$/, "ISBN should be 10 or 13 digits.")
    .optional(),
  category: z.string().min(2).max(40),
  shelf: z.string().max(20).optional(),
  copies: z.coerce.number().int().min(1, "At least one copy.").max(500),
})

export async function saveBook(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("library.manage")
    const id = text(form, "id")
    const data = bookSchema.parse({
      title: text(form, "title"),
      author: text(form, "author"),
      isbn: text(form, "isbn")?.replace(/\s/g, ""),
      category: text(form, "category") ?? "General",
      shelf: text(form, "shelf")?.toUpperCase(),
      copies: text(form, "copies") ?? "1",
    })
    if (id) {
      const out = await prisma.bookLoan.count({ where: { bookId: id, returnedAt: null } })
      if (data.copies < out) return fail(`${out} copies are out on loan; the library cannot own fewer than that.`)
    }
    const book = id ? await prisma.book.update({ where: { id }, data }) : await prisma.book.create({ data })
    await writeAudit({
      userId: user.id,
      action: id ? "UPDATE" : "CREATE",
      entityType: "Book",
      entityId: book.id,
      detail: { title: book.title, copies: book.copies },
    })
    revalidatePath("/library")
    return ok(`“${book.title}” saved (${book.copies} cop${book.copies === 1 ? "y" : "ies"}).`)
  })
}

export async function issueBookAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("library.manage")
    const bookId = text(form, "bookId")
    const studentId = text(form, "studentId")
    if (!bookId) return fail("Choose the book.")
    if (!studentId) return fail("Choose the student.")
    const today = schoolDay(lagosToday())!
    const dueOn = schoolDay(text(form, "dueOn")) ?? new Date(today.getTime() + LOAN_DAYS * 86_400_000)
    if (dueOn < today) return fail("The due date has already passed.")
    const loan = await issueBook({ bookId, studentId, dueOn, issuedById: user.id })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "BookLoan", entityId: loan.id, detail: { book: loan.book.title } })
    revalidatePath("/library")
    return ok(`“${loan.book.title}” lent to ${loan.student.firstName}, due back ${formatDate(dueOn)}.`)
  })
}

export async function returnBook(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("library.manage")
    const id = String(form.get("loanId"))
    const done = await prisma.bookLoan.updateMany({ where: { id, returnedAt: null }, data: { returnedAt: new Date() } })
    if (done.count === 0) return fail("This book has already been returned.")
    const loan = await prisma.bookLoan.findUniqueOrThrow({ where: { id }, include: { book: true, student: true } })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "BookLoan", entityId: id, detail: "returned" })
    revalidatePath("/library")
    return ok(`“${loan.book.title}” returned by ${loan.student.firstName}.`)
  })
}

/** A reminder to every family with a book past its due date. */
export async function remindOverdue(_: ActionState, _form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("library.manage")
    const late = await prisma.bookLoan.findMany({
      where: { returnedAt: null, dueOn: { lt: schoolDay(lagosToday())! } },
      include: { book: true },
    })
    if (late.length === 0) return fail("No books are overdue.")
    const titles = new Map<string, string[]>()
    for (const l of late) titles.set(l.studentId, [...(titles.get(l.studentId) ?? []), `“${l.book.title}”`])
    const sent = await notifyEachFamily([...titles.keys()], (s) => ({
      title: "Library book overdue",
      message: `${s.firstName} has ${titles.get(s.id)!.join(", ")} past the due date. Please return ${titles.get(s.id)!.length === 1 ? "it" : "them"} to the library.`,
      actionUrl: "/my/library",
    }))
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "LibraryReminder", detail: { students: titles.size, notices: sent } })
    return ok(
      `Reminders sent for ${titles.size} student${titles.size === 1 ? "" : "s"} (${late.length} book${late.length === 1 ? "" : "s"}).`
    )
  })
}
