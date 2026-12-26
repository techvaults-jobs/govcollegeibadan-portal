import type { Metadata } from "next"
import Link from "next/link"
import { Landmark } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { paystackConfigured } from "@/lib/paystack"
import { getSettings, termLabel } from "@/lib/terms"
import { formatDate, formatDateTime, fullName, isOverdue, naira } from "@/lib/utils"
import { payInvoiceOnline } from "@/app/actions/fees"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table"

export const metadata: Metadata = { title: "Fees & Payments" }

export default async function MyFeesPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  if (ids.length === 0) return <EmptyState title="No student linked">Contact the bursary to link your child to your login.</EmptyState>

  const [students, settings] = await Promise.all([
    prisma.student.findMany({
      where: { id: { in: ids } },
      include: {
        classArm: true,
        invoices: {
          where: { status: { not: "CANCELLED" } },
          include: {
            term: { include: { session: true } },
            lines: { orderBy: { createdAt: "asc" } },
            payments: { where: { status: "SUCCESS" }, orderBy: { paidAt: "desc" } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    getSettings(),
  ])
  const online = paystackConfigured()

  return (
    <div className="space-y-8">
      <PageHeader
        title="Fees & Payments"
        description="Pay school fees, hostel fees and levies online by card, bank transfer or USSD. Your receipt is issued as soon as Paystack confirms the payment."
      />
      {students.map((student) => (
        <section key={student.id} className="space-y-4">
          <h2 className="font-heading text-xl font-bold text-navy">
            {fullName(student)}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              · {student.classArm?.name} · {student.admissionNo}
            </span>
          </h2>
          {student.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No bills yet.</p> : null}
          {student.invoices.map((invoice) => {
            const balance = invoice.totalKobo - invoice.paidKobo
            return (
              <Card key={invoice.id}>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{termLabel(invoice.term)}</CardTitle>
                    <CardDescription className="font-mono">{invoice.number}</CardDescription>
                  </div>
                  <span className="flex flex-wrap items-center gap-2">
                    {invoice.dueDate && balance > 0 && invoice.status !== "CANCELLED" ? (
                      <Badge variant={isOverdue(invoice) ? "danger" : "muted"}>
                        {isOverdue(invoice) ? "Overdue since" : "Due by"} {formatDate(invoice.dueDate)}
                      </Badge>
                    ) : null}
                    <StatusBadge status={invoice.status} />
                  </span>
                </CardHeader>
                <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                  <div>
                    <Table stack={false}>
                      <TBody>
                        {invoice.lines.map((line) => (
                          <TR key={line.id}>
                            <TD>{line.description}</TD>
                            <TD className={line.amountKobo < 0 ? "text-right text-emerald-700" : "text-right"}>
                              {line.amountKobo < 0 ? `− ${naira(-line.amountKobo)}` : naira(line.amountKobo)}
                            </TD>
                          </TR>
                        ))}
                        <TR className="font-semibold">
                          <TD>Total</TD>
                          <TD className="text-right">{naira(invoice.totalKobo)}</TD>
                        </TR>
                        <TR className="text-emerald-700">
                          <TD>Paid</TD>
                          <TD className="text-right">{naira(invoice.paidKobo)}</TD>
                        </TR>
                      </TBody>
                    </Table>
                    {invoice.payments.length ? (
                      <div className="mt-4">
                        <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Receipts</p>
                        <Table>
                          <THead>
                            <TR>
                              <TH>Date</TH>
                              <TH>Receipt</TH>
                              <TH className="text-right">Amount</TH>
                            </TR>
                          </THead>
                          <TBody>
                            {invoice.payments.map((p) => (
                              <TR key={p.id}>
                                <TD className="text-sm">{formatDateTime(p.paidAt)}</TD>
                                <TD>
                                  <Link className="font-mono text-xs text-secondary hover:underline" href={`/receipts/${p.reference}`}>
                                    {p.reference}
                                  </Link>
                                </TD>
                                <TD className="text-right">{naira(p.amountKobo)}</TD>
                              </TR>
                            ))}
                          </TBody>
                        </Table>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border bg-muted/30 p-4">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Balance to pay</p>
                    <p className="mt-1 font-heading text-3xl font-bold text-maroon">{naira(balance)}</p>
                    {balance > 0 && online ? (
                      <ActionForm action={payInvoiceOnline} className="mt-4 flex flex-col gap-2">
                        <input type="hidden" name="invoiceId" value={invoice.id} />
                        <label className="text-sm font-medium" htmlFor={`amt-${invoice.id}`}>
                          Amount to pay now (₦)
                        </label>
                        <Input id={`amt-${invoice.id}`} name="amount" inputMode="decimal" defaultValue={balance / 100} />
                        <p className="text-xs text-muted-foreground">You may pay part now (at least ₦10,000) and the rest later.</p>
                        <SubmitButton size="lg" pendingText="Opening Paystack…">
                          Pay online
                        </SubmitButton>
                        {settings.passPaystackFee ? (
                          <p className="text-xs text-muted-foreground">Paystack&apos;s processing fee is added at checkout.</p>
                        ) : null}
                      </ActionForm>
                    ) : null}
                    {balance > 0 && !online ? (
                      <p className="mt-3 text-sm text-muted-foreground">
                        Online payment is not switched on yet. Please pay by bank transfer.
                      </p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </section>
      ))}
      {settings.bankAccountNumber ? (
        <Card className="border-gold/50 bg-gold-50/50">
          <CardContent className="flex items-start gap-3 pt-5 text-sm">
            <Landmark className="mt-0.5 h-5 w-5 text-gold-700" />
            <div>
              <p className="font-semibold text-navy">Prefer a direct bank transfer?</p>
              <p className="mt-1">
                Pay into <strong>{settings.bankAccountName}</strong>, {settings.bankName}, account{" "}
                <strong className="font-mono">{settings.bankAccountNumber}</strong>. Use your child&apos;s admission number as the narration
                and send the teller or transfer receipt to the bursary. It will show here once the bursar records it.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
