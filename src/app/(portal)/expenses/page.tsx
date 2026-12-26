import type { Metadata } from "next"
import type { ExpenseStatus, Prisma } from "@prisma/client"
import { CheckCircle2, Wallet, XCircle, Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, PETTY_CASH_KOBO } from "@/lib/options"
import { formatDate, lagosToday, naira } from "@/lib/utils"
import { requestExpense, decideExpense, payExpense, withdrawExpense } from "@/app/actions/expenses"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { ActionDialog } from "@/components/forms/action-dialog"
import { UrlSelect } from "@/components/forms/url-filters"
import { Combobox } from "@/components/ui/combobox"
import { Bars } from "@/components/charts/bars"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Spending" }

const STATUS: Record<ExpenseStatus, { label: string; tone: "warning" | "default" | "danger" | "success" }> = {
  REQUESTED: { label: "Waiting for approval", tone: "warning" },
  APPROVED: { label: "Approved, to pay", tone: "default" },
  REJECTED: { label: "Not approved", tone: "danger" },
  PAID: { label: "Paid", tone: "success" },
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ category?: string; status?: string }> }) {
  const user = await requireCapability("expenses.request")
  const params = await searchParams
  const approver = can(user.role, "expenses.approve")
  const payer = can(user.role, "expenses.pay")
  const everything = approver || payer
  const term = await getCurrentTerm()
  const mine: Prisma.ExpenseWhereInput = everything ? {} : { requestedById: user.id }
  const listWhere: Prisma.ExpenseWhereInput = {
    ...mine,
    ...(params.category ? { category: params.category } : {}),
    ...(params.status && params.status in STATUS ? { status: params.status as ExpenseStatus } : {}),
  }
  const [waiting, toPay, list, byCategory, totals] = await Promise.all([
    prisma.expense.findMany({ where: { ...mine, status: "REQUESTED" }, orderBy: { createdAt: "asc" } }),
    prisma.expense.findMany({ where: { ...mine, status: "APPROVED" }, orderBy: { updatedAt: "asc" } }),
    prisma.expense.findMany({ where: listWhere, orderBy: { createdAt: "desc" }, take: 60 }),
    everything && term
      ? prisma.expense.groupBy({ by: ["category"], where: { termId: term.id, status: "PAID" }, _sum: { amountKobo: true } })
      : [],
    everything && term
      ? prisma.expense.groupBy({ by: ["status"], where: { termId: term.id }, _sum: { amountKobo: true }, _count: true })
      : [],
  ])
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set([...waiting, ...toPay, ...list].map((e) => e.requestedById))] } },
    select: { id: true, name: true },
  })
  const who = (id: string) => people.find((p) => p.id === id)?.name ?? "—"
  const sum = (s: ExpenseStatus) => totals.find((t) => t.status === s)?._sum.amountKobo ?? 0
  const categoryRows = [...byCategory].sort((a, b) => (b._sum.amountKobo ?? 0) - (a._sum.amountKobo ?? 0))
  const today = lagosToday()

  const line = (e: (typeof list)[number]) => (
    <span className="text-sm">
      <span className="font-medium">{e.description}</span>
      <span className="block text-xs text-muted-foreground">
        {e.category} · to {e.payee} · {e.number} · by {who(e.requestedById)}
      </span>
    </span>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Spending"
        description={
          everything
            ? `Money going out${term ? ` in ${termLabel(term)}` : ""}: requests, approvals and payments. Petty cash under ${naira(PETTY_CASH_KOBO)} recorded by the bursar approves itself.`
            : "Ask for money to be spent for your department and follow the request through approval and payment."
        }
        actions={
          <JumpButton target="ask-spending">
            <Plus /> Ask for spending
          </JumpButton>
        }
      />
      {everything ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat label="Paid this term" value={naira(sum("PAID"))} tone="maroon" icon={<Wallet className="h-5 w-5" />} />
          <Stat label="Approved, to pay" value={naira(sum("APPROVED"))} hint={`${toPay.length} items`} tone="gold" />
          <Stat label="Waiting for approval" value={naira(sum("REQUESTED"))} hint={`${waiting.length} requests`} />
          <Stat label="Not approved" value={totals.find((t) => t.status === "REJECTED")?._count ?? 0} hint="this term" />
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          {waiting.length || approver ? (
            <Card>
              <CardHeader>
                <CardTitle>Waiting for approval</CardTitle>
                {approver ? <CardDescription>The requester and the bursar are told your decision.</CardDescription> : null}
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>Request</TH>
                    <TH className="text-right">Amount</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {waiting.length === 0 ? <EmptyRow colSpan={3}>Nothing waiting.</EmptyRow> : null}
                  {waiting.map((e) => (
                    <TR key={e.id}>
                      <TD>{line(e)}</TD>
                      <TD className="whitespace-nowrap text-right font-semibold tabular-nums">{naira(e.amountKobo)}</TD>
                      <TD>
                        <div className="flex flex-wrap justify-end gap-2">
                          {approver && (e.requestedById !== user.id || user.role === "SUPER_ADMIN") ? (
                            <>
                              <ActionDialog
                                action={decideExpense}
                                trigger="Reject"
                                tone="danger"
                                icon={<XCircle />}
                                title={`Reject ${naira(e.amountKobo)}?`}
                                description={`${e.description}, requested by ${who(e.requestedById)}. They will see your reason.`}
                                submitLabel="Reject request"
                              >
                                <input type="hidden" name="expenseId" value={e.id} />
                                <input type="hidden" name="decision" value="reject" />
                                <Field label="Reason" htmlFor={`reject-${e.id}`}>
                                  <Textarea
                                    id={`reject-${e.id}`}
                                    name="note"
                                    rows={3}
                                    maxLength={200}
                                    required
                                    placeholder="e.g. Get two more quotations first."
                                  />
                                </Field>
                              </ActionDialog>
                              <ActionForm action={decideExpense} confirm={`Approve ${naira(e.amountKobo)} for ${e.description}?`}>
                                <input type="hidden" name="expenseId" value={e.id} />
                                <input type="hidden" name="decision" value="approve" />
                                <SubmitButton size="sm">Approve</SubmitButton>
                              </ActionForm>
                            </>
                          ) : e.requestedById === user.id ? (
                            <ActionForm action={withdrawExpense} confirm="Withdraw this request?">
                              <input type="hidden" name="expenseId" value={e.id} />
                              <SubmitButton size="sm" variant="ghost">
                                Withdraw
                              </SubmitButton>
                            </ActionForm>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}

          {toPay.length || payer ? (
            <Card>
              <CardHeader>
                <CardTitle>Approved, to pay</CardTitle>
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>Spending</TH>
                    <TH className="text-right">Amount</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {toPay.length === 0 ? <EmptyRow colSpan={3}>Nothing to pay.</EmptyRow> : null}
                  {toPay.map((e) => (
                    <TR key={e.id}>
                      <TD>{line(e)}</TD>
                      <TD className="whitespace-nowrap text-right font-semibold tabular-nums">{naira(e.amountKobo)}</TD>
                      <TD className="text-right">
                        {payer ? (
                          <ActionDialog
                            action={payExpense}
                            trigger="Mark paid"
                            triggerVariant="default"
                            tone="success"
                            icon={<CheckCircle2 />}
                            title={`Pay ${naira(e.amountKobo)} to ${e.payee}`}
                            description={e.description}
                            submitLabel="Mark paid"
                          >
                            <input type="hidden" name="expenseId" value={e.id} />
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="How it was paid" htmlFor={`method-${e.id}`}>
                                <Select id={`method-${e.id}`} name="method" defaultValue="Bank transfer">
                                  {PAYMENT_METHODS.map((m) => (
                                    <option key={m}>{m}</option>
                                  ))}
                                </Select>
                              </Field>
                              <Field label="Date paid" htmlFor={`paidOn-${e.id}`}>
                                <Input id={`paidOn-${e.id}`} name="paidOn" type="date" max={today} defaultValue={today} />
                              </Field>
                            </div>
                            <Field label="Reference" htmlFor={`ref-${e.id}`} hint="Transfer reference, cheque number or receipt number.">
                              <Input id={`ref-${e.id}`} name="reference" maxLength={80} />
                            </Field>
                          </ActionDialog>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <UrlSelect name="category" placeholder="Every category" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))} />
            <UrlSelect
              name="status"
              placeholder="Any status"
              options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{everything ? "All spending" : "My requests"}</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Spending</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {list.length === 0 ? <EmptyRow colSpan={3}>Nothing yet.</EmptyRow> : null}
                {list.map((e) => (
                  <TR key={e.id}>
                    <TD>{line(e)}</TD>
                    <TD>
                      <Badge variant={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>
                      <span className="block text-xs text-muted-foreground">
                        {e.status === "PAID" && e.paidOn
                          ? `${formatDate(e.paidOn)} · ${e.method}${e.reference ? ` · ${e.reference}` : ""}`
                          : (e.decisionNote ?? formatDate(e.createdAt))}
                      </span>
                    </TD>
                    <TD className="whitespace-nowrap text-right font-semibold tabular-nums">{naira(e.amountKobo)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>

        <div className="space-y-6">
          <Card id="ask-spending" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Ask for spending</CardTitle>
              <CardDescription>
                {user.role === "BURSAR"
                  ? `Under ${naira(PETTY_CASH_KOBO)} is petty cash and approves itself.`
                  : "The principal is told at once."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={requestExpense} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Category" htmlFor="category">
                  <Combobox id="category" name="category" required options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))} />
                </Field>
                <Field label="What for" htmlFor="description">
                  <Textarea
                    id="description"
                    name="description"
                    rows={2}
                    maxLength={300}
                    required
                    placeholder="Six mattresses for Grier House"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount (₦)" htmlFor="amount">
                    <Input id="amount" name="amount" inputMode="decimal" required placeholder="180000" />
                  </Field>
                  <Field label="Payee" htmlFor="payee">
                    <Input id="payee" name="payee" maxLength={120} required placeholder="Vitafoam, Ibadan" />
                  </Field>
                </div>
                <SubmitButton>Send request</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          {categoryRows.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Paid by category</CardTitle>
                <CardDescription>{term ? termLabel(term) : ""}</CardDescription>
              </CardHeader>
              <CardContent>
                <Bars
                  caption="Money paid out by category this term"
                  rows={categoryRows.map((c) => ({
                    label: c.category.split(" (")[0],
                    value: c._sum.amountKobo ?? 0,
                    display: naira(c._sum.amountKobo),
                  }))}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}
