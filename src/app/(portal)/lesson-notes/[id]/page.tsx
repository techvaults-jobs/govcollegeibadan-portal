import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { CheckCircle2, Printer, Undo2 } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { termLabel } from "@/lib/terms"
import { NOTE_STATUS } from "@/lib/lesson-note-ui"
import { formatDateTime } from "@/lib/utils"
import { reviewLessonNote } from "@/app/actions/lesson-notes"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { ActionDialog } from "@/components/forms/action-dialog"
import { PrintButton } from "@/components/forms/print-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Lesson note" }

export default async function LessonNotePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCapability("lessons.write")
  const { id } = await params
  const note = await prisma.lessonNote.findUnique({
    where: { id },
    include: { classSubject: { include: { classArm: true, subject: true, teacher: { include: { user: true } } } } },
  })
  if (!note) notFound()
  const reviewer = can(user.role, "lessons.review")
  const teaches = note.classSubject.teacherId === user.staffId || note.authorId === user.id
  if (!reviewer && !teaches) redirect("/lesson-notes?denied=1")
  const [term, people] = await Promise.all([
    prisma.term.findUniqueOrThrow({ where: { id: note.termId }, include: { session: true } }),
    prisma.user.findMany({
      where: { id: { in: [note.authorId, note.reviewerId].filter((x): x is string => Boolean(x)) } },
      select: { id: true, name: true },
    }),
  ])
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "—"
  const status = NOTE_STATUS[note.status]
  const sections: [string, string | null][] = [
    ["Objectives", note.objectives],
    ["Content", note.content],
    ["Activities", note.activities],
    ["Evaluation", note.assessment],
  ]
  const what = `${note.classSubject.classArm.name} ${note.classSubject.subject.name}, week ${note.week}`

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        back={{ href: `/lesson-notes?week=${note.week}`, label: "Lesson notes" }}
        title={note.topic}
        description={`${note.classSubject.classArm.name} · ${note.classSubject.subject.name} · week ${note.week}, ${termLabel(term)}`}
        actions={
          <>
            <PrintButton>
              <Printer /> Print
            </PrintButton>
            {teaches && note.status !== "APPROVED" ? (
              <Button asChild variant="outline">
                <Link href={`/lesson-notes/write?cs=${note.classSubjectId}&week=${note.week}`}>Edit</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={status.tone}>{status.label}</Badge>
        <span className="text-muted-foreground">
          By {name(note.authorId)} · last saved {formatDateTime(note.updatedAt)}
          {note.reviewedAt ? ` · reviewed by ${name(note.reviewerId)}, ${formatDateTime(note.reviewedAt)}` : ""}
        </span>
      </div>
      {note.reviewNote ? (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${note.status === "RETURNED" ? "border-red-200 bg-red-50 text-red-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}
        >
          <p className="font-semibold">Principal&apos;s comment</p>
          <p className="mt-0.5 whitespace-pre-line">{note.reviewNote}</p>
        </div>
      ) : null}
      {reviewer && note.status === "SUBMITTED" ? (
        <div className="no-print flex flex-wrap gap-2 rounded-lg border border-gold/40 bg-gold-50 p-3">
          <p className="mr-auto self-center text-sm font-medium text-navy">Review this note</p>
          <ActionDialog
            action={reviewLessonNote}
            trigger={
              <>
                <Undo2 /> Return with comment
              </>
            }
            triggerSize="default"
            tone="danger"
            icon={<Undo2 />}
            title="Return for changes"
            description={`${what}. The teacher sees your comment and can resubmit.`}
            submitLabel="Return note"
          >
            <input type="hidden" name="noteId" value={note.id} />
            <input type="hidden" name="decision" value="return" />
            <Field label="What should change" htmlFor="return-note">
              <Textarea
                id="return-note"
                name="note"
                rows={4}
                maxLength={1000}
                required
                placeholder="e.g. Add worked examples and an evaluation exercise."
              />
            </Field>
          </ActionDialog>
          <ActionForm
            action={reviewLessonNote}
            confirm={{ title: "Approve this note?", description: `${what}. It can no longer be edited.`, confirmLabel: "Approve" }}
          >
            <input type="hidden" name="noteId" value={note.id} />
            <input type="hidden" name="decision" value="approve" />
            <SubmitButton>
              <CheckCircle2 /> Approve
            </SubmitButton>
          </ActionForm>
        </div>
      ) : null}
      <Card>
        <CardContent className="space-y-5 p-5 sm:p-7">
          {sections
            .filter(([, body]) => body)
            .map(([heading, body]) => (
              <section key={heading}>
                <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-navy">{heading}</h2>
                <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed">{body}</p>
              </section>
            ))}
        </CardContent>
      </Card>
    </div>
  )
}
