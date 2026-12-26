import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { createSubject } from "@/app/actions/admin"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table"

export const metadata: Metadata = { title: "Subjects" }

export default async function SubjectsPage() {
  await requireCapability("classes.manage")
  const subjects = await prisma.subject.findMany({ include: { _count: { select: { classes: true } } }, orderBy: { name: "asc" } })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Subjects"
        description="Subjects taught in the junior and senior schools."
        actions={
          <JumpButton target="new-subject">
            <Plus /> New subject
          </JumpButton>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Subject</TH>
                <TH>Code</TH>
                <TH>Category</TH>
                <TH>Taught in</TH>
                <TH className="text-right">Classes</TH>
              </TR>
            </THead>
            <TBody>
              {subjects.map((s) => (
                <TR key={s.id}>
                  <TD className="font-medium">{s.name}</TD>
                  <TD className="font-mono text-xs">{s.code}</TD>
                  <TD>{s.category ? <Badge variant="muted">{s.category}</Badge> : null}</TD>
                  <TD className="text-sm">{[s.forJunior && "Junior", s.forSenior && "Senior"].filter(Boolean).join(" & ")}</TD>
                  <TD className="text-right">{s._count.classes}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card id="new-subject" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>New subject</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createSubject} resetOnSuccess className="flex flex-col gap-3">
              <Field label="Name" htmlFor="name">
                <Input id="name" name="name" required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Code" htmlFor="code">
                  <Input id="code" name="code" maxLength={5} placeholder="MUS" required />
                </Field>
                <Field label="Category" htmlFor="category">
                  <Input id="category" name="category" list="subcats" />
                  <datalist id="subcats">
                    {["Core", "Science", "Art", "Commercial", "Vocational"].map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </Field>
              </div>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="forJunior" defaultChecked className="accent-maroon" /> Junior
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="forSenior" defaultChecked className="accent-maroon" /> Senior
                </label>
              </div>
              <SubmitButton>Add subject</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
