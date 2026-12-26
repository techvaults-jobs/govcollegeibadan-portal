import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { createStudent } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentFields } from "@/components/students/student-fields"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export const metadata: Metadata = { title: "Admit a Student" }

export default async function NewStudentPage() {
  await requireCapability("students.manage")
  const [classes, houses] = await Promise.all([
    prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }),
    prisma.house.findMany({ orderBy: { name: "asc" } }),
  ])
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        back={{ href: "/students", label: "Students" }}
        title="Admit a Student"
        description="Creates the student record, the student's login, and links (or creates) the parent's login. Temporary passwords are shown once below."
      />
      <ActionForm action={createStudent} resetOnSuccess inlineResult className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Student</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Admission number" htmlFor="admissionNo" hint="Leave empty to generate the next number (GCI/year/0001).">
              <Input id="admissionNo" name="admissionNo" className="max-w-xs" />
            </Field>
            <StudentFields classes={classes} houses={houses} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Parent or guardian</CardTitle>
            <CardDescription>
              Enter the email of a parent already in the portal (for a sibling), or a new parent&apos;s details.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Parent's email" htmlFor="parentEmail">
              <Input id="parentEmail" name="parentEmail" type="email" />
            </Field>
            <Field label="Relationship" htmlFor="relationship">
              <Input id="relationship" name="relationship" defaultValue="Parent" />
            </Field>
            <Field label="Parent's full name (new parents only)" htmlFor="parentName">
              <Input id="parentName" name="parentName" placeholder="Mr Adewale Ogunleye" />
            </Field>
            <Field label="Parent's phone (new parents only)" htmlFor="parentPhone">
              <Input id="parentPhone" name="parentPhone" inputMode="tel" />
            </Field>
          </CardContent>
        </Card>
        <SubmitButton size="lg">Admit student</SubmitButton>
      </ActionForm>
    </div>
  )
}
