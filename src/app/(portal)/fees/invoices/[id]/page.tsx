import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Printer, X, Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDate, formatDateTime, fullName, isOverdue, labelize, naira } from "@/lib/utils"
import { termLabel } from "@/lib/terms"
import { recordPayment, cancelInvoice, addInvoiceAdjustment, deleteInvoiceAdjustment, setInvoiceDueDate } from "@/app/actions/fees"
import { feeCategoryOptions } from "@/lib/options"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { PrintButton } from "@/components/forms/print-button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Combobox } from "@/components/ui/combobox"

export const metadata: Metadata = { title: "Invoice" }

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCapability("fees.view")
  const { id } = await params
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      student: { include: { classArm: true, guardians: { include: { parent: { include: { user: true } } } } } },
      term: { include: { session: true } },
      lines: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" } },
    },
  })
  if (!invoice) notFound()
  const balance = invoice.totalKobo - invoice.paidKobo
  const canRecord = can(user.role, "payments.record") && invoice.status !== "CANCELLED" && balance > 0
  const canAdjust = can(user.role, "fees.manage") && invoice.status !== "CANCELLED"
  const billedCategories = [...new Set(invoice.lines.filter((l) => l.amountKobo > 0).map((l) => l.category))]

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/fees/invoices", label: "All invoices" }}
        title={`Invoice ${invoice.number}`}
        description={`${fullName(invoice.student)} · ${invoice.student.classArm?.name ?? ""} · ${termLabel(invoice.term)}`}
        actions={
          <>
            <PrintButton>
              <Printer /> Print
            </PrintButton>
            <Link
              href={`/students/${invoice.studentId}`}
              className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-semibold hover:bg-muted"
            >
              Student profile
            </Link>
            <JumpButton target="record-payment">
              <Plus /> Record a payment
            </JumpButton>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Items</CardTitle>
              <span className="flex flex-wrap items-center justify-end gap-2">
                {invoice.dueDate && invoice.status !== "PAID" && invoice.status !== "CANCELLED" ? (
                  <Badge variant={isOverdue(invoice) ? "danger" : "muted"}>
                    {isOverdue(invoice) ? "Overdue since" : "Due"} {formatDate(invoice.dueDate)}
                  </Badge>
                ) : null}
                <StatusBadge status={invoice.status} />
              </span>
            </CardHeader>
            <Table stack={false}>
              <THead>
                <TR>
                  <TH>Description</TH>
                  <TH className="hidden sm:table-cell">Category</TH>
                  <TH className="text-right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {invoice.lines.map((line) => (
                  <TR key={line.id}>
                    <TD>
                      {line.description}
                      {line.addedById ? (
                        <Badge variant={line.amountKobo < 0 ? "success" : "warning"} className="ml-2">
                          {line.amountKobo < 0 ? "Discount" : "Extra charge"}
                        </Badge>
                      ) : null}
                    </TD>
                    <TD className="hidden text-muted-foreground sm:table-cell">
                      {feeCategoryOptions.find((o) => o.value === line.category)?.label ?? labelize(line.category)}
                    </TD>
                    <TD className={line.amountKobo < 0 ? "text-right text-emerald-700" : "text-right"}>
                      <span className="inline-flex items-center gap-1">
                        {line.amountKobo < 0 ? `− ${naira(-line.amountKobo)}` : naira(line.amountKobo)}
                        {canAdjust && line.addedById ? (
                          <ActionForm
                            action={deleteInvoiceAdjustment}
                            confirm={`Remove "${line.description}" from this invoice?`}
                            className="no-print"
                          >
                            <input type="hidden" name="lineId" value={line.id} />
                            <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive" aria-label="Remove">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </ActionForm>
                        ) : null}
                      </span>
                    </TD>
                  </TR>
                ))}
                <TR className="bg-muted/40 font-semibold">
                  <TD>Total</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="text-right">{naira(invoice.totalKobo)}</TD>
                </TR>
                <TR className="font-semibold text-emerald-700">
                  <TD>Paid</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="text-right">{naira(invoice.paidKobo)}</TD>
                </TR>
                <TR className="text-lg font-bold text-maroon">
                  <TD>Balance</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="text-right">{naira(balance)}</TD>
                </TR>
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Reference</TH>
                  <TH>When</TH>
                  <TH>Channel</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {invoice.payments.length === 0 ? <EmptyRow colSpan={5}>No payments yet.</EmptyRow> : null}
                {invoice.payments.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <Link href={`/receipts/${p.reference}`} className="font-mono text-xs text-secondary hover:underline">
                        {p.reference}
                      </Link>
                      {p.note ? <p className="text-xs text-muted-foreground">{p.note}</p> : null}
                    </TD>
                    <TD className="whitespace-nowrap text-sm">{formatDateTime(p.paidAt ?? p.createdAt)}</TD>
                    <TD>
                      <Badge variant="muted">{p.channel.replace("_", " ")}</Badge>
                    </TD>
                    <TD>
                      <StatusBadge status={p.status} />
                    </TD>
                    <TD className="text-right font-semibold">{naira(p.amountKobo)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>

        <div className="no-print space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Parents</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {invoice.student.guardians.length === 0 ? <p className="text-muted-foreground">No parent linked.</p> : null}
              {invoice.student.guardians.map((g) => (
                <div key={g.id}>
                  <p className="font-medium">{g.parent.user.name}</p>
                  <p className="text-muted-foreground">
                    {g.parent.user.phone ?? ""} {g.parent.user.email ?? ""}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
          {canRecord ? (
            <Card id="record-payment" className="scroll-mt-24 transition-shadow">
              <CardHeader>
                <CardTitle>Record a payment</CardTitle>
              </CardHeader>
              <CardContent>
                <ActionForm action={recordPayment} resetOnSuccess className="flex flex-col gap-3">
                  <input type="hidden" name="invoiceId" value={invoice.id} />
                  <Field label="Amount received (₦)" htmlFor="amount" hint={`Balance: ${naira(balance)}`}>
                    <Input id="amount" name="amount" inputMode="decimal" defaultValue={balance / 100} required />
                  </Field>
                  <Field label="How it was paid" htmlFor="channel">
                    <Select id="channel" name="channel" defaultValue="BANK_TRANSFER">
                      <option value="BANK_TRANSFER">Bank transfer / deposit</option>
                      <option value="CASH">Cash at the bursary</option>
                      <option value="POS">POS</option>
                    </Select>
                  </Field>
                  <Field label="Date paid" htmlFor="paidAt">
                    <Input id="paidAt" name="paidAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
                  </Field>
                  <Field label="Paid by" htmlFor="payerName">
                    <Input id="payerName" name="payerName" placeholder="Name on the transfer" />
                  </Field>
                  <Field label="Note" htmlFor="note">
                    <Input id="note" name="note" placeholder="Bank, teller or transfer reference" />
                  </Field>
                  <SubmitButton>Record payment</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {canAdjust && balance > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Due date</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  {invoice.dueDate ? `Due ${formatDate(invoice.dueDate)}.` : "No due date."}{" "}
                  {invoice.dueNote ? <span className="font-medium text-foreground">{invoice.dueNote}.</span> : "Follows the term's date."}
                </p>
                <ActionForm action={setInvoiceDueDate} className="flex flex-col gap-3">
                  <input type="hidden" name="invoiceId" value={invoice.id} />
                  <Field label="Payment plan: pay by" htmlFor="dueDate">
                    <Input id="dueDate" name="dueDate" type="date" defaultValue={invoice.dueDate?.toISOString().slice(0, 10)} />
                  </Field>
                  <Field label="Agreement" htmlFor="dueNote">
                    <Input
                      id="dueNote"
                      name="dueNote"
                      placeholder="e.g. Two instalments agreed with Mrs Ojo"
                      defaultValue={invoice.dueNote ?? ""}
                    />
                  </Field>
                  <SubmitButton variant="outline">Set due date</SubmitButton>
                </ActionForm>
                {invoice.dueNote ? (
                  <ActionForm action={setInvoiceDueDate}>
                    <input type="hidden" name="invoiceId" value={invoice.id} />
                    <input type="hidden" name="reset" value="1" />
                    <SubmitButton variant="link" className="h-auto p-0">
                      Back to the term&apos;s due date
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          {canAdjust ? (
            <Card>
              <CardHeader>
                <CardTitle>Discount or extra charge</CardTitle>
              </CardHeader>
              <CardContent>
                <ActionForm action={addInvoiceAdjustment} resetOnSuccess className="flex flex-col gap-3">
                  <input type="hidden" name="invoiceId" value={invoice.id} />
                  <Field label="Type" htmlFor="kind">
                    <Select id="kind" name="kind" defaultValue="DISCOUNT">
                      <option value="DISCOUNT">Discount, scholarship or waiver</option>
                      <option value="CHARGE">Extra charge</option>
                    </Select>
                  </Field>
                  <Field label="Against" htmlFor="category" hint="A discount reduces what is owed for this item.">
                    <Combobox
                      id="category"
                      name="category"
                      required
                      defaultValue={billedCategories.includes("TUITION") ? "TUITION" : (billedCategories[0] ?? "OTHER")}
                      options={feeCategoryOptions.map((o) => ({
                        ...o,
                        hint: billedCategories.includes(o.value) ? "On this invoice" : undefined,
                      }))}
                    />
                  </Field>
                  <Field label="Amount (₦)" htmlFor="adj-amount">
                    <Input id="adj-amount" name="amount" inputMode="decimal" required />
                  </Field>
                  <Field label="Reason" htmlFor="adj-desc">
                    <Input id="adj-desc" name="description" placeholder="e.g. Staff child: 50% tuition" required />
                  </Field>
                  <SubmitButton variant="outline">Add to invoice</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {can(user.role, "fees.manage") && invoice.paidKobo === 0 && invoice.status !== "CANCELLED" ? (
            <ActionForm action={cancelInvoice} confirm="Cancel this invoice? The student will no longer owe it.">
              <input type="hidden" name="id" value={invoice.id} />
              <SubmitButton variant="outline" className="w-full text-destructive">
                Cancel invoice
              </SubmitButton>
            </ActionForm>
          ) : null}
          <p className="text-xs text-muted-foreground">Created {formatDate(invoice.createdAt)}</p>
        </div>
      </div>
    </div>
  )
}
