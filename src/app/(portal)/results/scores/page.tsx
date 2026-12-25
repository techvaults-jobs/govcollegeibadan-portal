import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName } from "@/lib/utils"
import { getSettings } from "@/lib/terms"
import { gradeBands } from "@/lib/grading"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { UrlSelect } from "@/components/forms/url-filters"
import { ScoreSheet } from "@/components/results/score-sheet"
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = { title: "Score Entry" }

export default async function ScoresPage({ searchParams }: { searchParams: Promise<{ class?: string; subject?: string; term?: string }> }) {
  const user = await requireCapability("scores.enter")
  const params = await searchParams
  const term = await resolveTerm(params.term)
  if (!term) return <EmptyState title="No term yet" />
  const any = can(user.role, "scores.any")

  // What this person may score: every offering for the principal, their own for a teacher.
  const offerings = await prisma.classSubject.findMany({
    where: any ? {} : { teacherId: user.staffId ?? "__none__" },
    include: { classArm: true, subject: true },
    orderBy: [{ classArm: { level: "asc" } }, { classArm: { arm: "asc" } }, { subject: { name: "asc" } }],
  })
  const arms = [...new Map(offerings.map((o) => [o.classArmId, o.classArm])).values()]
  const subjects = offerings.filter((o) => o.classArmId === params.class).map((o) => o.subject)
  const selected = offerings.find((o) => o.classArmId === params.class && o.subjectId === params.subject)

  let sheet = null
  if (selected) {
    const [students, scores, settings] = await Promise.all([
      prisma.student.findMany({
        where: { classArmId: selected.classArmId, status: "ACTIVE" },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      }),
      prisma.score.findMany({ where: { termId: term.id, subjectId: selected.subjectId, student: { classArmId: selected.classArmId } } }),
      getSettings(),
    ])
    const byStudent = new Map(scores.map((s) => [s.studentId, s]))
    const readOnly = !any && !term.isCurrent
    sheet = (
      <Card>
        <CardHeader>
          <CardTitle>
            {selected.classArm.name} · {selected.subject.name}
          </CardTitle>
          <CardDescription>
            {students.length} students · Grades:{" "}
            {gradeBands(selected.classArm.level)
              .map((b) => `${b.grade} ${b.min}+`)
              .join(", ")}
            {readOnly ? " · Past term, read only" : ""}
          </CardDescription>
        </CardHeader>
        <ScoreSheet
          key={`${selected.id}:${term.id}`}
          rows={students.map((s) => {
            const sc = byStudent.get(s.id)
            return {
              id: s.id,
              name: fullName(s),
              admissionNo: s.admissionNo,
              ca1: sc?.ca1 ?? null,
              ca2: sc?.ca2 ?? null,
              exam: sc?.exam ?? null,
            }
          })}
          limits={{ ca1Max: settings.ca1Max, ca2Max: settings.ca2Max, examMax: settings.examMax }}
          level={selected.classArm.level}
          classArmId={selected.classArmId}
          subjectId={selected.subjectId}
          termId={term.id}
          readOnly={readOnly}
        />
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Score Entry"
        description="Choose a class and subject, type each student's continuous assessment and exam scores, then save."
        actions={<TermSelect />}
      />
      {offerings.length === 0 ? (
        <EmptyState title="No subjects assigned to you">Ask the principal to assign your subjects and classes under Classes.</EmptyState>
      ) : (
        <div className="flex flex-wrap gap-2">
          <UrlSelect name="class" placeholder="Choose class" options={arms.map((a) => ({ value: a.id, label: a.name }))} />
          {params.class ? (
            <UrlSelect name="subject" placeholder="Choose subject" options={subjects.map((s) => ({ value: s.id, label: s.name }))} />
          ) : null}
        </div>
      )}
      {sheet}
      {!selected && !any && offerings.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Your subjects</CardTitle>
          </CardHeader>
          <div className="flex flex-wrap gap-2 px-5 pb-5">
            {offerings.map((o) => (
              <Button key={o.id} asChild variant="outline" size="sm">
                <Link href={`?class=${o.classArmId}&subject=${o.subjectId}${params.term ? `&term=${params.term}` : ""}`}>
                  {o.classArm.name} · {o.subject.name}
                </Link>
              </Button>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  )
}
