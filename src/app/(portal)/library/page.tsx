import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDate, fullName, lagosToday, schoolDay } from "@/lib/utils"
import { availability, LOAN_DAYS, MAX_LOANS } from "@/lib/library"
import { issueBookAction, returnBook, remindOverdue, saveBook } from "@/app/actions/library"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { RemotePicker, StudentPicker } from "@/components/forms/remote-picker"
import { UrlSearch } from "@/components/forms/url-filters"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Library" }

const DAY_MS = 86_400_000

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; edit?: string }> }) {
  await requireCapability("library.manage")
  const params = await searchParams
  const catalogue = params.view === "catalogue"
  const today = schoolDay(lagosToday())!
  const [titles, copies, out, overdueCount] = await Promise.all([
    prisma.book.count({ where: { isActive: true } }),
    prisma.book.aggregate({ where: { isActive: true }, _sum: { copies: true } }),
    prisma.bookLoan.count({ where: { returnedAt: null } }),
    prisma.bookLoan.count({ where: { returnedAt: null, dueOn: { lt: today } } }),
  ])

  const tabs = (
    <div className="flex gap-1 rounded-lg border bg-card p-1 sm:w-fit">
      {[
        ["", "Loans"],
        ["catalogue", "Catalogue"],
      ].map(([value, label]) => (
        <Link
          key={value}
          href={value ? `/library?view=${value}` : "/library"}
          className={`flex-1 rounded-md px-4 py-1.5 text-center text-sm font-semibold sm:flex-none ${
            (value === "catalogue") === catalogue ? "bg-navy text-white" : "text-muted-foreground hover:bg-muted"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Library"
        description={`Lend books to students (up to ${MAX_LOANS} at a time, ${LOAN_DAYS} days by default) and keep the catalogue.`}
        actions={
          <JumpButton target="lend-book">
            <Plus /> Lend a book
          </JumpButton>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Titles" value={titles} />
        <Stat label="Copies owned" value={copies._sum.copies ?? 0} />
        <Stat label="Out on loan" value={out} tone="gold" />
        <Stat label="Overdue" value={overdueCount} tone="maroon" />
      </div>
      {tabs}
      {catalogue ? <Catalogue q={params.q} edit={params.edit} /> : <Loans today={today} />}
    </div>
  )
}

async function Loans({ today }: { today: Date }) {
  const loans = await prisma.bookLoan.findMany({
    where: { returnedAt: null },
    include: { book: true, student: { include: { classArm: true } } },
    orderBy: { dueOn: "asc" },
    take: 200,
  })
  const overdue = loans.filter((l) => l.dueOn < today)
  const daysLate = (due: Date) => Math.round((today.getTime() - due.getTime()) / DAY_MS)
  const row = (l: (typeof loans)[number]) => (
    <TR key={l.id}>
      <TD>
        <span className="font-medium">{l.book.title}</span>
        <span className="block text-xs text-muted-foreground">
          {[l.book.author, l.book.shelf ? `Shelf ${l.book.shelf}` : null].filter(Boolean).join(" · ")}
        </span>
      </TD>
      <TD>
        {fullName(l.student)}
        <span className="block text-xs text-muted-foreground">{l.student.classArm?.name}</span>
      </TD>
      <TD className="whitespace-nowrap text-sm">
        {formatDate(l.dueOn)}
        {l.dueOn < today ? (
          <Badge variant="danger" className="ml-2">
            {daysLate(l.dueOn)} day{daysLate(l.dueOn) === 1 ? "" : "s"} late
          </Badge>
        ) : null}
      </TD>
      <TD className="text-right">
        <ActionForm action={returnBook}>
          <input type="hidden" name="loanId" value={l.id} />
          <SubmitButton size="sm" variant="secondary">
            Returned
          </SubmitButton>
        </ActionForm>
      </TD>
    </TR>
  )
  const head = (
    <THead>
      <TR>
        <TH>Book</TH>
        <TH>Borrower</TH>
        <TH>Due back</TH>
        <TH />
      </TR>
    </THead>
  )
  const defaultDue = new Date(today.getTime() + LOAN_DAYS * DAY_MS).toISOString().slice(0, 10)

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Overdue</CardTitle>
              <CardDescription>Past the due date and not yet returned.</CardDescription>
            </div>
            {overdue.length ? (
              <ActionForm
                action={remindOverdue}
                confirm={`Send a reminder to the families of ${new Set(overdue.map((l) => l.studentId)).size} students?`}
              >
                <SubmitButton size="sm" variant="outline">
                  Remind families
                </SubmitButton>
              </ActionForm>
            ) : null}
          </CardHeader>
          <Table>
            {head}
            <TBody>
              {overdue.length === 0 ? <EmptyRow colSpan={4}>Nothing overdue.</EmptyRow> : null}
              {overdue.map(row)}
            </TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Out on loan</CardTitle>
          </CardHeader>
          <Table>
            {head}
            <TBody>
              {loans.length === overdue.length ? <EmptyRow colSpan={4}>No other books out.</EmptyRow> : null}
              {loans.filter((l) => l.dueOn >= today).map(row)}
            </TBody>
          </Table>
        </Card>
      </div>
      <Card id="lend-book" className="scroll-mt-24 transition-shadow h-fit">
        <CardHeader>
          <CardTitle>Lend a book</CardTitle>
        </CardHeader>
        <CardContent>
          <ActionForm action={issueBookAction} resetOnSuccess className="flex flex-col gap-3">
            <Field label="Book" htmlFor="book">
              <RemotePicker
                endpoint="/api/library/books"
                name="bookId"
                id="book"
                placeholder="Title, author or ISBN"
                again="Choose another book"
              />
            </Field>
            <Field label="Student" htmlFor="student">
              <StudentPicker />
            </Field>
            <Field label="Due back" htmlFor="dueOn">
              <Input id="dueOn" name="dueOn" type="date" defaultValue={defaultDue} />
            </Field>
            <SubmitButton>Lend book</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  )
}

async function Catalogue({ q, edit }: { q?: string; edit?: string }) {
  const like = q ? { contains: q, mode: "insensitive" as const } : undefined
  const books = await prisma.book.findMany({
    where: { isActive: true, ...(like ? { OR: [{ title: like }, { author: like }, { isbn: like }, { category: like }] } : {}) },
    orderBy: [{ category: "asc" }, { title: "asc" }],
    take: 200,
  })
  const out = await availability(books.map((b) => b.id))
  const editing = edit ? await prisma.book.findUnique({ where: { id: edit } }) : null

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-3">
        <UrlSearch placeholder="Title, author, ISBN or category" />
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Title</TH>
                <TH>Category</TH>
                <TH>Shelf</TH>
                <TH className="text-right">On the shelf</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {books.length === 0 ? <EmptyRow colSpan={5}>{q ? "No books match." : "No books yet. Add the first one."}</EmptyRow> : null}
              {books.map((b) => {
                const shelf = b.copies - (out.get(b.id) ?? 0)
                return (
                  <TR key={b.id}>
                    <TD>
                      <span className="font-medium">{b.title}</span>
                      <span className="block text-xs text-muted-foreground">{[b.author, b.isbn].filter(Boolean).join(" · ")}</span>
                    </TD>
                    <TD className="text-sm">{b.category}</TD>
                    <TD className="text-sm">{b.shelf ?? "—"}</TD>
                    <TD className="text-right">
                      <Badge variant={shelf === 0 ? "danger" : "muted"}>
                        {shelf} of {b.copies}
                      </Badge>
                    </TD>
                    <TD className="text-right">
                      <Link
                        href={`/library?view=catalogue&edit=${b.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                        className="text-sm font-semibold text-secondary hover:underline"
                      >
                        Edit
                      </Link>
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </Card>
      </div>
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>{editing ? `Edit “${editing.title}”` : "Add a book"}</CardTitle>
        </CardHeader>
        <CardContent>
          <ActionForm action={saveBook} resetOnSuccess={!editing} className="flex flex-col gap-3" key={editing?.id ?? "new"}>
            {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
            <Field label="Title" htmlFor="title">
              <Input id="title" name="title" defaultValue={editing?.title} required maxLength={150} />
            </Field>
            <Field label="Author" htmlFor="author">
              <Input id="author" name="author" defaultValue={editing?.author ?? ""} maxLength={100} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category" htmlFor="category">
                <Input id="category" name="category" defaultValue={editing?.category ?? "General"} list="book-categories" required />
              </Field>
              <Field label="Shelf" htmlFor="shelf">
                <Input id="shelf" name="shelf" defaultValue={editing?.shelf ?? ""} placeholder="B3" maxLength={20} />
              </Field>
            </div>
            <datalist id="book-categories">
              {["Fiction", "Mathematics", "Sciences", "English", "History", "Reference", "Religion", "Languages", "General"].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ISBN" htmlFor="isbn">
                <Input id="isbn" name="isbn" defaultValue={editing?.isbn ?? ""} inputMode="numeric" maxLength={17} />
              </Field>
              <Field label="Copies" htmlFor="copies">
                <Input id="copies" name="copies" type="number" min={1} max={500} defaultValue={editing?.copies ?? 1} required />
              </Field>
            </div>
            <SubmitButton>{editing ? "Save changes" : "Add book"}</SubmitButton>
            {editing ? (
              <Link href="/library?view=catalogue" className="text-center text-sm text-muted-foreground hover:underline">
                Cancel editing
              </Link>
            ) : null}
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  )
}
