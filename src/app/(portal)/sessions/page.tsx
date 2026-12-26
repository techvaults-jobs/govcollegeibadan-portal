import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { TERM_LABELS } from "@/lib/terms"
import { createSession, setCurrentTerm, updateTerm } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Sessions & Terms" }

const d = (date: Date | null) => date?.toISOString().slice(0, 10) ?? ""

export default async function SessionsPage() {
  await requireCapability("sessions.manage")
  const sessions = await prisma.academicSession.findMany({ include: { terms: { orderBy: { name: "asc" } } }, orderBy: { name: "desc" } })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions & Terms"
        description="The current term drives fees, score entry, hostel checks and what everyone sees in the header."
      />
      <Card className="max-w-md">
        <CardContent className="pt-5">
          <ActionForm action={createSession} resetOnSuccess className="flex items-end gap-2">
            <Field label="New session" htmlFor="name" className="flex-1">
              <Input id="name" name="name" placeholder="2027/2028" required />
            </Field>
            <SubmitButton>Create</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      {sessions.map((s) => (
        <Card key={s.id}>
          <CardHeader className="flex-row items-center gap-3">
            <CardTitle>{s.name} Session</CardTitle>
            {s.isCurrent ? <Badge variant="success">Current</Badge> : null}
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-3">
            {s.terms.map((t) => (
              <div key={t.id} className={`rounded-lg border p-4 ${t.isCurrent ? "border-gold bg-gold-50/50" : ""}`}>
                <div className="mb-3 flex items-center justify-between">
                  <p className="font-heading text-lg font-bold text-navy">{TERM_LABELS[t.name]}</p>
                  {t.isCurrent ? (
                    <Badge variant="gold">Current term</Badge>
                  ) : (
                    <ActionForm
                      action={setCurrentTerm}
                      confirm={`Make ${TERM_LABELS[t.name]} ${s.name} the current term for the whole school?`}
                    >
                      <input type="hidden" name="termId" value={t.id} />
                      <SubmitButton size="sm" variant="outline">
                        Make current
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
                <ActionForm action={updateTerm} className="grid grid-cols-2 gap-2">
                  <input type="hidden" name="termId" value={t.id} />
                  <Field label="Starts" htmlFor={`s-${t.id}`}>
                    <Input id={`s-${t.id}`} name="startsOn" type="date" defaultValue={d(t.startsOn)} />
                  </Field>
                  <Field label="Ends" htmlFor={`e-${t.id}`}>
                    <Input id={`e-${t.id}`} name="endsOn" type="date" defaultValue={d(t.endsOn)} />
                  </Field>
                  <Field label="Next term begins" htmlFor={`n-${t.id}`}>
                    <Input id={`n-${t.id}`} name="nextTermBegins" type="date" defaultValue={d(t.nextTermBegins)} />
                  </Field>
                  <Field label="Days opened" htmlFor={`o-${t.id}`}>
                    <Input id={`o-${t.id}`} name="daysOpened" type="number" min={0} defaultValue={t.daysOpened ?? ""} />
                  </Field>
                  <Field
                    label="Fees due by"
                    htmlFor={`f-${t.id}`}
                    className="col-span-2"
                    hint="Invoices without a payment plan take this date."
                  >
                    <Input id={`f-${t.id}`} name="feesDueOn" type="date" defaultValue={d(t.feesDueOn)} />
                  </Field>
                  <SubmitButton size="sm" variant="outline" className="col-span-2">
                    Save dates
                  </SubmitButton>
                </ActionForm>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
