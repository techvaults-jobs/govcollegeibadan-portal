import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import type { ClassLevel } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { fullName } from "@/lib/utils"
import { setFormTeacher, setSubjectTeachers, addSubjectToClass, removeSubjectFromClass, promoteClass } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Select } from "@/components/ui/input"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Combobox } from "@/components/ui/combobox"

export const metadata: Metadata = { title: "Class" }

const NEXT: Record<ClassLevel, ClassLevel | null> = { JSS1: "JSS2", JSS2: "JSS3", JSS3: "SSS1", SSS1: "SSS2", SSS2: "SSS3", SSS3: null }

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("classes.manage")
  const { id } = await params
  const arm = await prisma.classArm.findUnique({
    where: { id },
    include: {
      subjects: { include: { subject: true }, orderBy: { subject: { name: "asc" } } },
      students: { where: { status: "ACTIVE" }, orderBy: [{ lastName: "asc" }] },
    },
  })
  if (!arm) notFound()
  const nextLevel = NEXT[arm.level]
  const [teachers, otherSubjects, nextArms] = await Promise.all([
    prisma.staff.findMany({
      where: { user: { isActive: true, role: { in: ["TEACHER", "PRINCIPAL", "HOUSE_MASTER"] } } },
      include: { user: true },
      orderBy: { user: { name: "asc" } },
    }),
    prisma.subject.findMany({ where: { id: { notIn: arm.subjects.map((s) => s.subjectId) } }, orderBy: { name: "asc" } }),
    nextLevel ? prisma.classArm.findMany({ where: { level: nextLevel }, orderBy: { arm: "asc" } }) : [],
  ])
  const teacherOptions = teachers.map((t) => ({
    value: t.id,
    label: [t.title, t.user.name].filter(Boolean).join(" "),
    hint: t.designation ?? undefined,
  }))

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/classes", label: "All classes" }}
        title={arm.name}
        description={`${arm.students.length} active students`}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Subjects &amp; teachers</CardTitle>
            <CardDescription>The teacher set here is the only one who can enter that subject&apos;s scores for this class.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={setSubjectTeachers} className="space-y-2">
              <input type="hidden" name="classArmId" value={arm.id} />
              {arm.subjects.map((o) => (
                <div key={o.id} className="grid grid-cols-[minmax(0,1fr)_1fr] items-center gap-3 border-b py-1.5">
                  <span className="text-sm font-medium">{o.subject.name}</span>
                  <Combobox
                    name={`teacher_${o.id}`}
                    defaultValue={o.teacherId ?? ""}
                    emptyLabel="No teacher"
                    placeholder="Type a teacher's name"
                    aria-label={`Teacher for ${o.subject.name}`}
                    options={teacherOptions}
                  />
                </div>
              ))}
              <SubmitButton className="mt-2">Save teachers</SubmitButton>
            </ActionForm>
            <div className="mt-6 flex flex-wrap gap-2 border-t pt-4">
              {otherSubjects.length ? (
                <ActionForm action={addSubjectToClass} className="flex gap-2">
                  <input type="hidden" name="classArmId" value={arm.id} />
                  <Combobox
                    name="subjectId"
                    required
                    className="w-56"
                    placeholder="Subject to add"
                    aria-label="Subject to add"
                    options={otherSubjects.map((s) => ({ value: s.id, label: s.name, hint: s.code }))}
                  />
                  <SubmitButton size="sm" variant="outline">
                    Add subject
                  </SubmitButton>
                </ActionForm>
              ) : null}
              <ActionForm action={removeSubjectFromClass} className="flex gap-2">
                <Combobox
                  name="id"
                  required
                  className="w-56"
                  placeholder="Subject to remove"
                  aria-label="Subject to remove"
                  options={arm.subjects.map((o) => ({ value: o.id, label: o.subject.name }))}
                />
                <SubmitButton size="sm" variant="ghost" className="text-destructive">
                  Remove subject
                </SubmitButton>
              </ActionForm>
            </div>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Form teacher</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={setFormTeacher} className="flex gap-2">
                <input type="hidden" name="classArmId" value={arm.id} />
                <Combobox
                  name="staffId"
                  defaultValue={arm.formTeacherId ?? ""}
                  emptyLabel="None"
                  placeholder="Type a teacher's name"
                  aria-label="Form teacher"
                  className="flex-1"
                  options={teacherOptions}
                />
                <SubmitButton variant="outline">Save</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card className="border-gold/60">
            <CardHeader>
              <CardTitle>End of session</CardTitle>
              <CardDescription>
                {nextLevel ? "Move every active student up to the next class." : "Graduate every active student in this class."} Students
                whose third-term report says &ldquo;to repeat&rdquo; stay in {arm.name}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm
                action={promoteClass}
                confirm={
                  nextLevel
                    ? `Promote the students of ${arm.name}? Anyone marked to repeat stays behind.`
                    : `Graduate the students of ${arm.name}? Their logins will close. Anyone marked to repeat stays.`
                }
                className="flex gap-2"
              >
                <input type="hidden" name="classArmId" value={arm.id} />
                {nextLevel ? (
                  <Select name="toClassArmId" defaultValue={nextArms.find((a) => a.arm === arm.arm)?.id} aria-label="Promote into">
                    {nextArms.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                ) : null}
                <SubmitButton variant="gold">{nextLevel ? "Promote" : "Graduate class"}</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Students</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Admission no.</TH>
                </TR>
              </THead>
              <TBody>
                {arm.students.length === 0 ? <EmptyRow colSpan={2}>No students.</EmptyRow> : null}
                {arm.students.map((s) => (
                  <TR key={s.id}>
                    <TD>
                      <Link href={`/students/${s.id}`} className="text-secondary hover:underline">
                        {fullName(s)}
                      </Link>
                    </TD>
                    <TD className="font-mono text-xs">{s.admissionNo}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
      </div>
    </div>
  )
}
