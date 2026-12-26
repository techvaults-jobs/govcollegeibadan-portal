import "server-only"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/errors"

/** Most books a student may have out at once, and the usual loan length. */
export const MAX_LOANS = 3
export const LOAN_DAYS = 14

/**
 * Lends a copy to a student. The book's row is locked for the length of the
 * transaction, so two librarians cannot both lend the last copy.
 */
export async function issueBook(input: { bookId: string; studentId: string; dueOn: Date; issuedById: string }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Book" WHERE id = ${input.bookId} FOR UPDATE`
    const book = await tx.book.findUniqueOrThrow({ where: { id: input.bookId } })
    if (!book.isActive) throw new UserError("This book has been withdrawn from the library.")
    const student = await tx.student.findUniqueOrThrow({ where: { id: input.studentId } })
    if (student.status !== "ACTIVE") throw new UserError("Only students in school can borrow books.")
    const [out, held] = await Promise.all([
      tx.bookLoan.count({ where: { bookId: book.id, returnedAt: null } }),
      tx.bookLoan.count({ where: { studentId: student.id, returnedAt: null } }),
    ])
    if (out >= book.copies) throw new UserError(`All ${book.copies} cop${book.copies === 1 ? "y" : "ies"} of “${book.title}” are out.`)
    if (held >= MAX_LOANS) throw new UserError(`${student.firstName} already has ${MAX_LOANS} books out. One must come back first.`)
    return tx.bookLoan.create({ data: input, include: { book: true, student: true } })
  })
}

/** Copies on the shelf for each book. */
export async function availability(bookIds: string[]) {
  const out = await prisma.bookLoan.groupBy({ by: ["bookId"], where: { bookId: { in: bookIds }, returnedAt: null }, _count: true })
  return new Map(out.map((o) => [o.bookId, o._count]))
}
