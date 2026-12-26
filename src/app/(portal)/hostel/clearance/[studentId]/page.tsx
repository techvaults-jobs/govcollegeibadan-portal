import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Lock } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { getCurrentTerm } from "@/lib/terms"
import { hostelFeePaid } from "@/lib/invoices"
import { fullName } from "@/lib/utils"
import { saveChecklist } from "@/app/actions/hostel"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent } from "@/components/ui/card"

export const metadata: Metadata = { title: "Check Items" }

export default async function ChecklistTickPage({ params }: { params: Promise<{ studentId: string }> }) {
  await requireCapability("hostel.manage")
  const { studentId } = await params
  const term = await getCurrentTerm()
  if (!term) return <EmptyState title="No current term" />
  const student = await prisma.student.findUnique({ where: { id: studentId }, include: { classArm: true, house: true } })
  if (!student || !student.isBoarder) notFound()

  const paid = await hostelFeePaid(student.id, term.id)
  const [items, ticks] = await Promise.all([
    prisma.checklistItem.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }] }),
    prisma.checklistTick.findMany({ where: { studentId, termId: term.id } }),
  ])
  const done = new Set(ticks.map((t) => t.itemId))
  const groups = [...new Set(items.map((i) => i.category))]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        back={{ href: "/hostel/clearance", label: "Resumption check" }}
        title={fullName(student)}
        description={`${student.admissionNo} · ${student.classArm?.name} · ${student.house?.name ?? ""} House`}
      />
      {!paid ? (
        <EmptyState title="Hostel fee not paid">
          <Lock className="mx-auto mb-2 h-6 w-6" />
          The checklist opens once the hostel fee for this term is paid. Send the parent to the bursary or ask them to pay online.
        </EmptyState>
      ) : (
        <Card>
          <CardContent className="pt-5">
            <ActionForm action={saveChecklist} className="space-y-6">
              <input type="hidden" name="studentId" value={student.id} />
              <input type="hidden" name="termId" value={term.id} />
              {groups.map((group) => (
                <fieldset key={group}>
                  <legend className="gold-rule mb-3 font-heading text-lg font-bold text-navy">{group}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {items
                      .filter((i) => i.category === group)
                      .map((item) => (
                        <label
                          key={item.id}
                          className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50"
                        >
                          <input
                            type="checkbox"
                            name="items"
                            value={item.id}
                            defaultChecked={done.has(item.id)}
                            className="mt-0.5 h-5 w-5 accent-emerald-600"
                          />
                          <span>
                            <span className="font-medium">
                              {item.name} <span className="text-muted-foreground">× {item.quantity}</span>
                            </span>
                            {item.description ? <span className="block text-xs text-muted-foreground">{item.description}</span> : null}
                          </span>
                        </label>
                      ))}
                  </div>
                </fieldset>
              ))}
              <SubmitButton size="lg" className="w-full">
                Save checklist
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
