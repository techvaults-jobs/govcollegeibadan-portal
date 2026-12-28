import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { MAX_TERM_WEEKS, termWeek } from "@/lib/lesson-notes"
import { saveLessonNote } from "@/app/actions/lesson-notes"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export const metadata: Metadata = { title: "Write a lesson note" }

export default async function WriteLessonNotePage({ searchParams }: { searchParams: Promise<{ cs?: string; week?: string }> }) {
  const user = await requireCapability("lessons.write")
  const { cs, week: weekParam } = await searchParams
  const term = await getCurrentTerm()
  if (!term || !cs) redirect("/lesson-notes")
  const offering = await prisma.classSubject.findUnique({ where: { id: cs }, include: { classArm: true, subject: true } })
  if (!offering) notFound()
  if (!can(user.role, "scores.any") && offering.teacherId !== user.staffId) redirect("/lesson-notes?denied=1")
  const asked = Number(weekParam)
  const week = Number.isInteger(asked) && asked >= 1 && asked <= MAX_TERM_WEEKS ? asked : termWeek(term)
  const note = await prisma.lessonNote.findUnique({ where: { classSubjectId_termId_week: { classSubjectId: cs, termId: term.id, week } } })
  if (note?.status === "APPROVED") redirect(`/lesson-notes/${note.id}`)
  // The previous week's topic helps keep the scheme of work in order.
  const previous =
    week > 1
      ? await prisma.lessonNote.findUnique({
          where: { classSubjectId_termId_week: { classSubjectId: cs, termId: term.id, week: week - 1 } },
          select: { topic: true },
        })
      : null

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        back={{ href: `/lesson-notes?week=${week}`, label: "Lesson notes" }}
        title={`${offering.classArm.name} · ${offering.subject.name}`}
        description={`${note ? "Revise the" : "Write the"} lesson note for week ${week}, ${termLabel(term)}.${previous ? ` Last week: ${previous.topic}.` : ""}`}
      />
      {note?.status === "RETURNED" && note.reviewNote ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p className="font-semibold">Returned by the principal</p>
          <p className="mt-0.5 whitespace-pre-line">{note.reviewNote}</p>
        </div>
      ) : null}
      <Card>
        <CardContent className="p-5 sm:p-6">
          <ActionForm action={saveLessonNote} className="flex flex-col gap-4">
            <input type="hidden" name="classSubjectId" value={offering.id} />
            <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
              <Field label="Week" htmlFor="week">
                <Select id="week" name="week" defaultValue={String(week)}>
                  {Array.from({ length: MAX_TERM_WEEKS }, (_, i) => (
                    <option key={i} value={i + 1}>
                      Week {i + 1}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Topic" htmlFor="topic">
                <Input
                  id="topic"
                  name="topic"
                  required
                  maxLength={160}
                  defaultValue={note?.topic}
                  placeholder="e.g. Simultaneous linear equations"
                />
              </Field>
            </div>
            <Field label="Objectives" htmlFor="objectives" hint="By the end of the week, students should be able to…">
              <Textarea id="objectives" name="objectives" rows={3} required maxLength={2000} defaultValue={note?.objectives} />
            </Field>
            <Field label="Content" htmlFor="content" hint="The main points, worked examples and notes for the board.">
              <Textarea id="content" name="content" rows={10} required maxLength={8000} defaultValue={note?.content} />
            </Field>
            <Field label="Activities (optional)" htmlFor="activities" hint="What students do: class work, group work, practicals.">
              <Textarea id="activities" name="activities" rows={3} maxLength={3000} defaultValue={note?.activities ?? ""} />
            </Field>
            <Field label="Evaluation (optional)" htmlFor="assessment" hint="Questions or tasks that check what was learnt.">
              <Textarea id="assessment" name="assessment" rows={3} maxLength={2000} defaultValue={note?.assessment ?? ""} />
            </Field>
            <SubmitButton className="self-start">{note ? "Resubmit for review" : "Submit for review"}</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  )
}
