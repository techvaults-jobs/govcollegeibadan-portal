import type { Metadata } from "next"
import Link from "next/link"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDate, fullName, isOverdue, lagosToday, naira, schoolDay } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Pager } from "@/components/ui/pager"
import { ExportLink } from "@/components/forms/export-link"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Invoices" }

const PAGE_SIZE = 50

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ term?: string; q?: string; status?: string; class?: string; page?: string }>
}) {
  await requireCapability("fees.view")
  const params = await searchParams
  const term = await resolveTerm(params.term)
  if (!term) return <EmptyState title="No term yet" />
  const page = Math.max(1, Number(params.page) || 1)

  const where: Prisma.InvoiceWhereInput = {
    termId: term.id,
    ...(params.status === "OVERDUE"
      ? { status: { in: ["UNPAID", "PART_PAID"] }, dueDate: { lt: schoolDay(lagosToday())! } }
      : params.status
        ? { status: params.status as Prisma.InvoiceWhereInput["status"] }
        : {}),
    student: {
      ...(params.class ? { classArmId: params.class } : {}),
      ...(params.q
        ? {
            OR: [
              { firstName: { contains: params.q, mode: "insensitive" } },
              { lastName: { contains: params.q, mode: "insensitive" } },
              { admissionNo: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
  }
  const [invoices, count, classes] = await Promise.all([
    prisma.invoice.findMany({
      where,
      include: { student: { include: { classArm: true } } },
      orderBy: [{ student: { classArm: { name: "asc" } } }, { student: { lastName: "asc" } }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.invoice.count({ where }),
    prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }),
  ])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Every student's bill for the term. Open one to record a bank transfer or cash payment."
        actions={
          <>
            <TermSelect />
            <ExportLink href={`/api/export/debtors?term=${term.id}`}>Debtors list</ExportLink>
            <a
              href="/messages?preset=fees"
              className="inline-flex h-10 items-center justify-center rounded-md border px-4 text-sm font-semibold hover:bg-muted"
            >
              Send fee reminders
            </a>
            <ExportLink href={`/api/export/invoices?term=${term.id}`}>All invoices</ExportLink>
          </>
        }
      />
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Name or admission no." />
        <UrlSelect name="class" placeholder="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <UrlSelect
          name="status"
          placeholder="Any status"
          options={["UNPAID", "PART_PAID", "OVERDUE", "PAID", "CANCELLED"].map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase() }))}
        />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Invoice</TH>
              <TH>Student</TH>
              <TH>Class</TH>
              <TH className="text-right">Total</TH>
              <TH className="text-right">Paid</TH>
              <TH className="text-right">Balance</TH>
              <TH>Due</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {invoices.length === 0 ? <EmptyRow colSpan={8}>No invoices match. Bill students from Fees & Levies.</EmptyRow> : null}
            {invoices.map((inv) => (
              <TR key={inv.id}>
                <TD>
                  <Link href={`/fees/invoices/${inv.id}`} className="font-mono text-xs font-semibold text-secondary hover:underline">
                    {inv.number}
                  </Link>
                </TD>
                <TD>
                  <p className="font-medium">{fullName(inv.student)}</p>
                  <p className="text-xs text-muted-foreground">{inv.student.admissionNo}</p>
                </TD>
                <TD>{inv.student.classArm?.name}</TD>
                <TD className="text-right">{naira(inv.totalKobo)}</TD>
                <TD className="text-right text-emerald-700">{naira(inv.paidKobo)}</TD>
                <TD className="text-right font-semibold">{naira(inv.totalKobo - inv.paidKobo)}</TD>
                <TD className={isOverdue(inv) ? "whitespace-nowrap font-semibold text-maroon" : "whitespace-nowrap text-muted-foreground"}>
                  {inv.dueDate ? formatDate(inv.dueDate) : "—"}
                  {inv.dueNote ? <span className="block text-xs font-normal text-muted-foreground">Plan</span> : null}
                </TD>
                <TD>
                  {isOverdue(inv) ? <Badge variant="danger">Overdue</Badge> : <StatusBadge status={inv.status} />}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Pager page={page} count={count} pageSize={PAGE_SIZE} params={params} />
      </Card>
    </div>
  )
}
