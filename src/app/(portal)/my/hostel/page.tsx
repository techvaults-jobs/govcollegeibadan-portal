import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2, Circle, Lock } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { hostelFeePaid } from "@/lib/invoices"
import { fullName } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { PrintButton } from "@/components/forms/print-button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = { title: "Hostel Checklist" }

export default async function MyHostelPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const term = await getCurrentTerm()
  if (!term) return <EmptyState title="No current term" />
  const boarders = await prisma.student.findMany({
    where: { id: { in: ids }, isBoarder: true },
    include: { house: true, hostelAllocations: { where: { termId: term.id } }, checklistTicks: { where: { termId: term.id } } },
  })
  if (boarders.length === 0) return <EmptyState title="No boarders">None of your children is a boarder this term.</EmptyState>
  const items = await prisma.checklistItem.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }] })
  const groups = [...new Set(items.map((i) => i.category))]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hostel Checklist"
        description={`What to bring for ${termLabel(term)}. The list opens once the hostel fee is paid; at resumption the house master ticks each item.`}
        actions={<PrintButton>Print list</PrintButton>}
      />
      {await Promise.all(
        boarders.map(async (b) => {
          const paid = await hostelFeePaid(b.id, term.id)
          const done = new Set(b.checklistTicks.map((t) => t.itemId))
          const alloc = b.hostelAllocations[0]
          return (
            <Card key={b.id}>
              <CardHeader>
                <CardTitle>{fullName(b)}</CardTitle>
                <CardDescription>
                  {b.house ? `${b.house.name} House` : ""} {alloc?.room ? `· Room ${alloc.room}` : ""}{" "}
                  {alloc?.bed ? `· Bed ${alloc.bed}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!paid ? (
                  <div className="flex flex-col items-center gap-3 rounded-lg bg-muted/50 px-6 py-10 text-center">
                    <Lock className="h-8 w-8 text-muted-foreground" />
                    <p className="font-semibold text-navy">Pay the hostel fee to see the full list</p>
                    <Button asChild>
                      <Link href="/my/fees">Pay fees</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-6 md:grid-cols-2">
                    {groups.map((g) => (
                      <div key={g}>
                        <p className="gold-rule mb-2 font-heading font-bold text-navy">{g}</p>
                        <ul className="space-y-1.5">
                          {items
                            .filter((i) => i.category === g)
                            .map((i) => (
                              <li key={i.id} className="flex items-start gap-2 text-sm">
                                {done.has(i.id) ? (
                                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                ) : (
                                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                                )}
                                <span>
                                  {i.name} <strong>× {i.quantity}</strong>
                                  {i.description ? <span className="block text-xs text-muted-foreground">{i.description}</span> : null}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })
      )}
    </div>
  )
}
