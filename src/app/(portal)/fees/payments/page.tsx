import type { Metadata } from "next"
import Link from "next/link"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDateTime, fullName, naira } from "@/lib/utils"
import { PURPOSE_LABELS } from "@/lib/options"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Pager } from "@/components/ui/pager"
import { ExportLink } from "@/components/forms/export-link"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Payments" }

const PAGE_SIZE = 50

type Params = { q?: string; status?: string; channel?: string; purpose?: string; from?: string; to?: string; page?: string }

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireCapability("fees.view")
  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const from = params.from ? new Date(`${params.from}T00:00:00+01:00`) : undefined
  const to = params.to ? new Date(`${params.to}T23:59:59+01:00`) : undefined

  const where: Prisma.PaymentWhereInput = {
    ...(params.status ? { status: params.status as Prisma.PaymentWhereInput["status"] } : {}),
    ...(params.channel ? { channel: params.channel as Prisma.PaymentWhereInput["channel"] } : {}),
    ...(params.purpose ? { purpose: params.purpose as Prisma.PaymentWhereInput["purpose"] } : {}),
    ...(from || to ? { createdAt: { gte: from, lte: to } } : {}),
    ...(params.q
      ? {
          OR: [
            { reference: { contains: params.q, mode: "insensitive" } },
            { payerName: { contains: params.q, mode: "insensitive" } },
            {
              invoice: {
                student: {
                  OR: [
                    { lastName: { contains: params.q, mode: "insensitive" } },
                    { admissionNo: { contains: params.q, mode: "insensitive" } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  }
  const [payments, count, sums] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: { invoice: { include: { student: true } }, order: { include: { student: true } }, wallet: { include: { student: true } } },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({ by: ["channel"], where: { ...where, status: "SUCCESS" }, _sum: { amountKobo: true } }),
  ])
  const total = sums.reduce((s, r) => s + (r._sum.amountKobo ?? 0), 0)
  const by = (c: string) => sums.find((s) => s.channel === c)?._sum.amountKobo ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Every payment from every channel. Online payments are confirmed with Paystack before they count."
        actions={<ExportLink href={`/api/export/payments?from=${params.from ?? ""}&to=${params.to ?? ""}`}>Download (CSV)</ExportLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Received (filtered)" value={naira(total)} tone="green" />
        <Stat label="Paystack" value={naira(by("PAYSTACK"))} />
        <Stat label="Bank transfer" value={naira(by("BANK_TRANSFER"))} tone="gold" />
        <Stat label="Cash & POS" value={naira(by("CASH") + by("POS"))} tone="maroon" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UrlSearch placeholder="Reference, payer, student" />
        <UrlSelect
          name="purpose"
          placeholder="Any purpose"
          options={Object.entries(PURPOSE_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <UrlSelect
          name="channel"
          placeholder="Any channel"
          options={["PAYSTACK", "BANK_TRANSFER", "CASH", "POS"].map((c) => ({ value: c, label: c.replace("_", " ").toLowerCase() }))}
        />
        <UrlSelect
          name="status"
          placeholder="Any status"
          options={["SUCCESS", "PENDING", "FAILED", "ABANDONED", "REVERSED"].map((s) => ({ value: s, label: s.toLowerCase() }))}
        />
        <form className="flex items-center gap-2">
          {Object.entries(params)
            .filter(([k, v]) => v && !["from", "to", "page"].includes(k))
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
          <Input type="date" name="from" defaultValue={params.from} className="w-auto" aria-label="From" />
          <Input type="date" name="to" defaultValue={params.to} className="w-auto" aria-label="To" />
          <Button variant="outline" type="submit">
            Apply
          </Button>
        </form>
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Reference</TH>
              <TH>When</TH>
              <TH>Student</TH>
              <TH>For</TH>
              <TH>Channel</TH>
              <TH>Status</TH>
              <TH className="text-right">Amount</TH>
            </TR>
          </THead>
          <TBody>
            {payments.length === 0 ? <EmptyRow colSpan={7}>No payments match.</EmptyRow> : null}
            {payments.map((p) => {
              const student = p.invoice?.student ?? p.order?.student ?? p.wallet?.student
              return (
                <TR key={p.id}>
                  <TD>
                    <Link href={`/receipts/${p.reference}`} className="font-mono text-xs font-semibold text-secondary hover:underline">
                      {p.reference}
                    </Link>
                  </TD>
                  <TD className="whitespace-nowrap text-sm">{formatDateTime(p.paidAt ?? p.createdAt)}</TD>
                  <TD>{student ? fullName(student) : (p.payerName ?? "—")}</TD>
                  <TD>{PURPOSE_LABELS[p.purpose]}</TD>
                  <TD>
                    <Badge variant="muted">{p.channel.replace("_", " ")}</Badge>
                  </TD>
                  <TD>
                    <StatusBadge status={p.status} />
                  </TD>
                  <TD className="text-right font-semibold">{naira(p.amountKobo)}</TD>
                </TR>
              )
            })}
          </TBody>
        </Table>
        <Pager page={page} count={count} pageSize={PAGE_SIZE} params={params} />
      </Card>
    </div>
  )
}
