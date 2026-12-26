import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDate, lagosToday, naira, schoolDay } from "@/lib/utils"
import { PURPOSE_LABELS, feeCategoryOptions } from "@/lib/options"
import { termLabel } from "@/lib/terms"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { ExportLink } from "@/components/forms/export-link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Collections Report" }

type Params = { term?: string; from?: string; to?: string }

const CHANNEL_LABELS: Record<string, string> = { PAYSTACK: "Paystack (online)", BANK_TRANSFER: "Bank transfer", CASH: "Cash", POS: "POS" }
const DAY_MS = 86_400_000

/** Lagos is UTC+1 all year (no daylight saving), so a Lagos day is a fixed UTC window. */
const lagosStart = (day: string) => new Date(`${day}T00:00:00+01:00`)
const lagosEnd = (day: string) => new Date(`${day}T23:59:59.999+01:00`)

export default async function CollectionsReportPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireCapability("fees.view")
  const params = await searchParams
  const term = await resolveTerm(params.term)

  const today = lagosToday()
  const to = schoolDay(params.to) ? params.to! : today
  const fallbackFrom = new Date(lagosStart(to).getTime() - 29 * DAY_MS + 3_600_000).toISOString().slice(0, 10)
  const from = schoolDay(params.from) && params.from! <= to ? params.from! : fallbackFrom
  const window = { gte: lagosStart(from), lte: lagosEnd(to) }

  const [daily, byPurpose, byChannel, reversed, classes, categories, discounts, overdue, spent] = await Promise.all([
    prisma.$queryRaw<{ day: string; kobo: bigint; n: number }[]>`
      SELECT to_char((("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos')::date, 'YYYY-MM-DD') AS day,
             SUM("amountKobo")::bigint AS kobo, COUNT(*)::int AS n
      FROM "Payment"
      WHERE status = 'SUCCESS' AND "paidAt" >= ${window.gte} AND "paidAt" <= ${window.lte}
      GROUP BY 1 ORDER BY 1`,
    prisma.payment.groupBy({ by: ["purpose"], where: { status: "SUCCESS", paidAt: window }, _sum: { amountKobo: true }, _count: true }),
    prisma.payment.groupBy({ by: ["channel"], where: { status: "SUCCESS", paidAt: window }, _sum: { amountKobo: true }, _count: true }),
    prisma.payment.aggregate({ where: { status: "REVERSED", reversedAt: window }, _sum: { amountKobo: true }, _count: true }),
    term
      ? prisma.$queryRaw<{ id: string | null; name: string | null; students: number; billed: bigint; paid: bigint; cleared: number }[]>`
          SELECT c.id, c.name, COUNT(i.id)::int AS students, SUM(i."totalKobo")::bigint AS billed,
                 SUM(i."paidKobo")::bigint AS paid, (COUNT(*) FILTER (WHERE i.status = 'PAID'))::int AS cleared
          FROM "Invoice" i
          JOIN "Student" s ON s.id = i."studentId"
          LEFT JOIN "ClassArm" c ON c.id = s."classArmId"
          WHERE i."termId" = ${term.id} AND i.status <> 'CANCELLED'
          GROUP BY c.id, c.name, c.level
          ORDER BY c.level NULLS LAST, c.name`
      : [],
    term
      ? prisma.invoiceLine.groupBy({
          by: ["category"],
          where: { invoice: { termId: term.id, status: { not: "CANCELLED" } }, amountKobo: { gt: 0 } },
          _sum: { amountKobo: true },
        })
      : [],
    term
      ? prisma.invoiceLine.aggregate({
          where: { invoice: { termId: term.id, status: { not: "CANCELLED" } }, amountKobo: { lt: 0 } },
          _sum: { amountKobo: true },
          _count: true,
        })
      : null,
    term
      ? prisma.invoice.aggregate({
          where: { termId: term.id, status: { in: ["UNPAID", "PART_PAID"] }, dueDate: { lt: schoolDay(today)! } },
          _sum: { totalKobo: true, paidKobo: true },
          _count: true,
        })
      : null,
    prisma.expense.aggregate({
      where: { status: "PAID", paidOn: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
      _sum: { amountKobo: true },
      _count: true,
    }),
  ])

  // Every day in the window, including days nothing came in.
  const perDay = new Map(daily.map((d) => [d.day, { kobo: Number(d.kobo), n: d.n }]))
  const days: { day: string; kobo: number; n: number }[] = []
  for (let t = lagosStart(from).getTime(); t <= lagosStart(to).getTime(); t += DAY_MS) {
    const day = new Date(t + 3_600_000).toISOString().slice(0, 10)
    days.push({ day, ...(perDay.get(day) ?? { kobo: 0, n: 0 }) })
  }
  const periodTotal = days.reduce((sum, d) => sum + d.kobo, 0)
  const periodCount = days.reduce((sum, d) => sum + d.n, 0)
  const busiest = Math.max(1, ...days.map((d) => d.kobo))

  const classRows = classes.map((c) => ({ ...c, billed: Number(c.billed), paid: Number(c.paid) }))
  const termBilled = classRows.reduce((sum, c) => sum + c.billed, 0)
  const termPaid = classRows.reduce((sum, c) => sum + c.paid, 0)
  const rate = (paid: number, billed: number) => (billed ? Math.round((paid / billed) * 100) : 0)
  const categoryLabel = (value: string) => feeCategoryOptions.find((o) => o.value === value)?.label ?? value

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections Report"
        description="Money received by day, channel and purpose, and how each class stands on the term's fees."
        actions={<ExportLink href={`/api/export/payments?from=${from}&to=${to}`}>Payments in period (CSV)</ExportLink>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <TermSelect />
        <form className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {params.term ? <input type="hidden" name="term" value={params.term} /> : null}
          <Input type="date" name="from" defaultValue={from} max={today} className="w-auto max-sm:flex-1" aria-label="From" />
          <Input type="date" name="to" defaultValue={to} max={today} className="w-auto max-sm:flex-1" aria-label="To" />
          <Button variant="outline" type="submit" className="max-sm:w-full">
            Apply dates
          </Button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          label="Received in period"
          value={naira(periodTotal)}
          hint={`${periodCount} payments · ${formatDate(lagosStart(from))} to ${formatDate(lagosStart(to))}`}
          tone="green"
        />
        <Stat label="Reversed in period" value={naira(reversed._sum.amountKobo)} hint={`${reversed._count} payments`} tone="maroon" />
        <Stat
          label={term ? `Billed, ${termLabel(term)}` : "Billed"}
          value={naira(termBilled)}
          hint={discounts?._count ? `After ${naira(-(discounts._sum.amountKobo ?? 0))} in discounts` : undefined}
        />
        <Stat
          label="Collected on term fees"
          value={`${rate(termPaid, termBilled)}%`}
          hint={`${naira(termBilled - termPaid)} outstanding`}
          tone="gold"
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Income and expenditure</CardTitle>
          <CardDescription>
            {formatDate(lagosStart(from))} to {formatDate(lagosStart(to))}: everything received against spending marked paid.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Received</p>
            <p className="font-heading text-2xl font-bold text-emerald-800">{naira(periodTotal)}</p>
            <p className="text-xs text-emerald-800">{periodCount} payments</p>
          </div>
          <div className="rounded-md border border-maroon/20 bg-maroon-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-maroon">Paid out</p>
            <p className="font-heading text-2xl font-bold text-maroon">{naira(spent._sum.amountKobo)}</p>
            <p className="text-xs text-maroon">
              {spent._count} items ·{" "}
              <Link href="/expenses?status=PAID" className="underline underline-offset-2">
                spending
              </Link>
            </p>
          </div>
          <div className="rounded-md border p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Balance</p>
            <p
              className={`font-heading text-2xl font-bold ${periodTotal - (spent._sum.amountKobo ?? 0) >= 0 ? "text-navy" : "text-maroon"}`}
            >
              {naira(periodTotal - (spent._sum.amountKobo ?? 0))}
            </p>
            <p className="text-xs text-muted-foreground">received less paid out</p>
          </div>
        </CardContent>
      </Card>
      {overdue?._count ? (
        <div className="flex flex-col gap-3 rounded-lg border border-maroon/20 bg-maroon/5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong className="text-maroon">{overdue._count} invoices are past their due date</strong>, with{" "}
            {naira((overdue._sum.totalKobo ?? 0) - (overdue._sum.paidKobo ?? 0))} still owed.
          </p>
          <span className="flex gap-2">
            <Link
              href={`/fees/invoices?status=OVERDUE${term ? `&term=${term.id}` : ""}`}
              className="font-semibold text-secondary hover:underline"
            >
              See them
            </Link>
            <a href="/messages?preset=overdue" className="font-semibold text-secondary hover:underline">
              Send reminders
            </a>
          </span>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Received each day</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {periodTotal === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nothing received in this period.</p> : null}
            {periodTotal > 0
              ? [...days].reverse().map((d) => (
                  <Link
                    key={d.day}
                    href={`/fees/payments?status=SUCCESS&from=${d.day}&to=${d.day}`}
                    className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded px-1 py-0.5 text-sm hover:bg-muted/50"
                  >
                    <span className="text-muted-foreground">{formatDate(lagosStart(d.day))}</span>
                    <span className="h-3 rounded-sm bg-muted">
                      <span className="block h-3 rounded-sm bg-maroon" style={{ width: `${(d.kobo / busiest) * 100}%` }} />
                    </span>
                    <span className="min-w-[6.5rem] text-right font-medium tabular-nums">{d.kobo ? naira(d.kobo) : "—"}</span>
                  </Link>
                ))
              : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>By purpose</CardTitle>
            </CardHeader>
            <Table>
              <TBody>
                {byPurpose.length === 0 ? <EmptyRow colSpan={3}>None in this period.</EmptyRow> : null}
                {byPurpose.map((p) => (
                  <TR key={p.purpose}>
                    <TD>{PURPOSE_LABELS[p.purpose]}</TD>
                    <TD className="text-muted-foreground">{p._count}</TD>
                    <TD className="text-right font-semibold">{naira(p._sum.amountKobo)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>By channel</CardTitle>
            </CardHeader>
            <Table>
              <TBody>
                {byChannel.length === 0 ? <EmptyRow colSpan={3}>None in this period.</EmptyRow> : null}
                {byChannel.map((c) => (
                  <TR key={c.channel}>
                    <TD>{CHANNEL_LABELS[c.channel]}</TD>
                    <TD className="text-muted-foreground">{c._count}</TD>
                    <TD className="text-right font-semibold">{naira(c._sum.amountKobo)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Term fees by class{term ? `: ${termLabel(term)}` : ""}</CardTitle>
          <p className="text-sm text-muted-foreground">Students are counted in the class they are in now.</p>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Class</TH>
              <TH className="text-right">Students</TH>
              <TH className="text-right">Fully paid</TH>
              <TH className="text-right">Billed</TH>
              <TH className="text-right">Paid</TH>
              <TH className="text-right">Outstanding</TH>
              <TH className="text-right">Collected</TH>
            </TR>
          </THead>
          <TBody>
            {classRows.length === 0 ? <EmptyRow colSpan={7}>No invoices for this term yet.</EmptyRow> : null}
            {classRows.map((c) => (
              <TR key={c.id ?? "none"}>
                <TD className="font-medium">
                  {c.id ? (
                    <Link href={`/fees/invoices?class=${c.id}${term ? `&term=${term.id}` : ""}`} className="text-secondary hover:underline">
                      {c.name}
                    </Link>
                  ) : (
                    "No class"
                  )}
                </TD>
                <TD className="text-right">{c.students}</TD>
                <TD className="text-right">{c.cleared}</TD>
                <TD className="text-right">{naira(c.billed)}</TD>
                <TD className="text-right text-emerald-700">{naira(c.paid)}</TD>
                <TD className="text-right text-maroon">{naira(c.billed - c.paid)}</TD>
                <TD className="text-right font-semibold">{rate(c.paid, c.billed)}%</TD>
              </TR>
            ))}
            {classRows.length > 0 ? (
              <TR className="bg-muted/40 font-semibold">
                <TD>Whole school</TD>
                <TD className="text-right">{classRows.reduce((s, c) => s + c.students, 0)}</TD>
                <TD className="text-right">{classRows.reduce((s, c) => s + c.cleared, 0)}</TD>
                <TD className="text-right">{naira(termBilled)}</TD>
                <TD className="text-right text-emerald-700">{naira(termPaid)}</TD>
                <TD className="text-right text-maroon">{naira(termBilled - termPaid)}</TD>
                <TD className="text-right">{rate(termPaid, termBilled)}%</TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      </Card>

      {categories.length ? (
        <Card>
          <CardHeader>
            <CardTitle>What was billed{term ? `: ${termLabel(term)}` : ""}</CardTitle>
          </CardHeader>
          <Table>
            <TBody>
              {[...categories]
                .sort((a, b) => (b._sum.amountKobo ?? 0) - (a._sum.amountKobo ?? 0))
                .map((c) => (
                  <TR key={c.category}>
                    <TD>{categoryLabel(c.category)}</TD>
                    <TD className="text-right">{naira(c._sum.amountKobo)}</TD>
                  </TR>
                ))}
              {discounts?._count ? (
                <TR className="text-emerald-700">
                  <TD>Discounts and waivers ({discounts._count})</TD>
                  <TD className="text-right">− {naira(-(discounts._sum.amountKobo ?? 0))}</TD>
                </TR>
              ) : null}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </div>
  )
}
