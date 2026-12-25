import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { CLASS_LEVELS, levelLabel } from "@/lib/options"
import { createClassArm } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export const metadata: Metadata = { title: "Classes" }

const UNIT_NAMES = { JSS_I: "Junior Secondary School I", JSS_II: "Junior Secondary School II", SSS: "Senior Secondary School" }
const UNIT_SHORT = { JSS_I: "JSS I", JSS_II: "JSS II", SSS: "Senior" }

export default async function ClassesPage() {
  await requireCapability("classes.manage")
  const arms = await prisma.classArm.findMany({
    include: {
      formTeacher: { include: { user: true } },
      _count: { select: { students: { where: { status: "ACTIVE" } }, subjects: true } },
    },
    orderBy: [{ level: "asc" }, { arm: "asc" }],
  })
  return (
    <div className="space-y-8">
      <PageHeader
        title="Classes"
        description="The three school units, their class arms, form teachers and subjects. Open a class to assign teachers or promote students."
      />
      {(["JSS_I", "JSS_II", "SSS"] as const).map((unit) => (
        <section key={unit}>
          <h2 className="gold-rule mb-4 font-heading text-xl font-bold text-navy">{UNIT_NAMES[unit]}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {arms
              .filter((a) => a.unit === unit)
              .map((a) => (
                <Link
                  key={a.id}
                  href={`/classes/${a.id}`}
                  className="surface-card block p-4 transition hover:border-maroon/40 hover:shadow-md"
                >
                  <p className="font-heading text-xl font-bold text-navy">{a.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {a._count.students} / {a.capacity} students · {a._count.subjects} subjects
                  </p>
                  <p className="mt-2 text-sm">
                    {a.formTeacher ? (
                      `Form teacher: ${a.formTeacher.title ?? ""} ${a.formTeacher.user.name}`
                    ) : (
                      <span className="text-destructive">No form teacher</span>
                    )}
                  </p>
                </Link>
              ))}
          </div>
        </section>
      ))}
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Add a class arm</CardTitle>
        </CardHeader>
        <CardContent>
          <ActionForm action={createClassArm} resetOnSuccess className="grid grid-cols-3 gap-3">
            <Field label="Level" htmlFor="level">
              <Select id="level" name="level">
                {CLASS_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {levelLabel(l)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Arm" htmlFor="arm">
              <Input id="arm" name="arm" placeholder="E" maxLength={2} required />
            </Field>
            <Field label="Unit" htmlFor="unit">
              <Select id="unit" name="unit">
                {Object.entries(UNIT_SHORT).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <SubmitButton className="col-span-3">Add class</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  )
}
