import type { Metadata } from "next"
import { Trash2, Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { naira, labelize } from "@/lib/utils"
import { TERM_LABELS } from "@/lib/terms"
import { CLASS_LEVELS, feeCategoryOptions, levelLabel } from "@/lib/options"
import { createFeeItem, deleteFeeItem, billStudents } from "@/app/actions/fees"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat, EmptyState } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Combobox } from "@/components/ui/combobox"

export const metadata: Metadata = { title: "Fees & Levies" }

export default async function FeesPage({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const user = await requireCapability("fees.view")
  const term = await resolveTerm((await searchParams).term)
  if (!term) return <EmptyState title="No term yet">Create a session and its terms under Sessions & Terms first.</EmptyState>
  const manage = can(user.role, "fees.manage")

  const [fees, totals, invoiceCount] = await Promise.all([
    prisma.feeItem.findMany({
      where: { termId: term.id },
      include: { _count: { select: { lines: true } } },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.invoice.aggregate({ where: { termId: term.id, status: { not: "CANCELLED" } }, _sum: { totalKobo: true, paidKobo: true } }),
    prisma.invoice.count({ where: { termId: term.id, status: { not: "CANCELLED" } } }),
  ])
  const billed = totals._sum.totalKobo ?? 0
  const paid = totals._sum.paidKobo ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Levies"
        description={`What each student pays for ${TERM_LABELS[term.name]} ${term.session.name}. Fees can target boarders, day students, or particular classes.`}
        actions={
          <>
            <TermSelect />
            <JumpButton target="add-fee">
              <Plus /> Add a fee or levy
            </JumpButton>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Billed" value={naira(billed)} hint={`${invoiceCount} invoices`} />
        <Stat
          label="Collected"
          value={naira(paid)}
          hint={billed ? `${Math.round((paid / billed) * 100)}% collected` : undefined}
          tone="green"
        />
        <Stat label="Outstanding" value={naira(billed - paid)} tone="maroon" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Fee items</CardTitle>
              <CardDescription>Mandatory items are billed to every student they apply to.</CardDescription>
            </div>
            {manage ? (
              <ActionForm action={billStudents} confirm="Create or update invoices for every active student this term?">
                <input type="hidden" name="termId" value={term.id} />
                <SubmitButton variant="secondary" pendingText="Billing…">
                  Bill students
                </SubmitButton>
              </ActionForm>
            ) : null}
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Fee</TH>
                <TH>Category</TH>
                <TH>Who pays</TH>
                <TH className="text-right">Amount</TH>
                {manage ? <TH /> : null}
              </TR>
            </THead>
            <TBody>
              {fees.length === 0 ? <EmptyRow colSpan={5}>No fees set for this term yet.</EmptyRow> : null}
              {fees.map((fee) => (
                <TR key={fee.id}>
                  <TD>
                    <p className="font-medium">{fee.name}</p>
                    {!fee.isMandatory ? <Badge variant="muted">Optional</Badge> : null}
                  </TD>
                  <TD>{labelize(fee.category)}</TD>
                  <TD className="text-sm">
                    {fee.audience === "ALL" ? "All students" : fee.audience === "BOARDERS" ? "Boarders" : "Day students"}
                    {fee.levels.length ? (
                      <span className="block text-xs text-muted-foreground">{fee.levels.map(levelLabel).join(", ")}</span>
                    ) : null}
                  </TD>
                  <TD className="text-right font-semibold">{naira(fee.amountKobo)}</TD>
                  {manage ? (
                    <TD className="text-right">
                      {fee._count.lines === 0 ? (
                        <ActionForm action={deleteFeeItem} confirm={`Remove ${fee.name}?`}>
                          <input type="hidden" name="id" value={fee.id} />
                          <SubmitButton variant="ghost" size="icon" pendingText="" aria-label={`Remove ${fee.name}`}>
                            <Trash2 className="text-destructive" />
                          </SubmitButton>
                        </ActionForm>
                      ) : (
                        <span className="text-xs text-muted-foreground">On {fee._count.lines} invoices</span>
                      )}
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>

        {manage ? (
          <Card id="add-fee" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Add a fee or levy</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createFeeItem} resetOnSuccess className="flex flex-col gap-4">
                <input type="hidden" name="termId" value={term.id} />
                <Field label="Name" htmlFor="name">
                  <Input id="name" name="name" placeholder="e.g. Development Levy" required />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Category" htmlFor="category">
                    <Combobox id="category" name="category" defaultValue="OTHER" required options={[...feeCategoryOptions]} />
                  </Field>
                  <Field label="Amount (₦)" htmlFor="amount">
                    <Input id="amount" name="amount" inputMode="decimal" placeholder="25000" required />
                  </Field>
                </div>
                <Field label="Who pays" htmlFor="audience">
                  <Select id="audience" name="audience" defaultValue="ALL">
                    <option value="ALL">All students</option>
                    <option value="BOARDERS">Boarders only</option>
                    <option value="DAY_STUDENTS">Day students only</option>
                  </Select>
                </Field>
                <fieldset>
                  <legend className="text-sm font-medium">Classes</legend>
                  <p className="text-xs text-muted-foreground">Leave all unticked to charge every class.</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {CLASS_LEVELS.map((level) => (
                      <label key={level} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="levels" value={level} className="accent-maroon" /> {levelLabel(level)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="flex items-center gap-2 text-sm">
                  <input type="hidden" name="isMandatory" value="off" />
                  <input type="checkbox" name="isMandatory" value="on" defaultChecked className="accent-maroon" /> Mandatory (bill
                  automatically)
                </label>
                <SubmitButton>Add fee</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
