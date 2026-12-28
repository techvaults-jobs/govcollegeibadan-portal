import type { Metadata } from "next"
import Link from "next/link"
import type { LessonNoteStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { MAX_TERM_WEEKS, termWeek } from "@/lib/lesson-notes"
import { NOTE_STATUS } from "@/lib/lesson-note-ui"
import { formatDate } from "@/lib/utils"
import { PageHeader, Stat, EmptyState } from "@/components/layout/page-header"
import { UrlSelect } from "@/components/forms/url-filters"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Lesson Notes" }

export default async function LessonNotesPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requireCapability("lessons.write")
  const reviewer = can(user.role, "lessons.review")
  const term = await getCurrentTerm()
  if (!term)
    return <EmptyState title="No current term">Lesson notes are kept by term. Ask the administrator to set the current term.</EmptyState>
  const thisWeek = termWeek(term)
  const asked = Number((await searchParams).week)
  const week = Number.isInteger(asked) && asked >= 1 && asked <= MAX_TERM_WEEKS ? asked : thisWeek

  const [mine, waiting, allTaught] = await Promise.all([
    user.staffId
      ? prisma.classSubject.findMany({
          where: { teacherId: user.staffId },
          include: { classArm: true, subject: true, lessonNotes: { where: { termId: term.id, week } } },
          orderBy: [{ classArm: { level: "asc" } }, { classArm: { arm: "asc" } }, { subject: { name: "asc" } }],
        })
      : [],
    reviewer
      ? prisma.lessonNote.findMany({
          where: { termId: term.id, status: "SUBMITTED" },
          include: { classSubject: { include: { classArm: true, subject: true, teacher: { include: { user: true } } } } },
          orderBy: { updatedAt: "asc" },
          take: 100,
        })
      : [],
    reviewer
      ? prisma.classSubject.findMany({
          where: { teacherId: { not: null } },
          include: {
            classArm: true,
            subject: true,
            teacher: { include: { user: true } },
            lessonNotes: { where: { termId: term.id, week }, select: { status: true } },
          },
          orderBy: [{ classArm: { level: "asc" } }, { classArm: { arm: "asc" } }],
        })
      : [],
  ])

  const counts = { due: allTaught.length, SUBMITTED: 0, APPROVED: 0, RETURNED: 0, MISSING: 0 }
  const missingByTeacher = new Map<string, { name: string; classes: string[] }>()
  for (const cs of allTaught) {
    const status: LessonNoteStatus | "MISSING" = cs.lessonNotes.length ? cs.lessonNotes[0].status : "MISSING"
    counts[status]++
    if (status === "MISSING" && cs.teacher) {
      const entry = missingByTeacher.get(cs.teacher.id) ?? { name: cs.teacher.user.name, classes: [] }
      entry.classes.push(`${cs.classArm.name} ${cs.subject.name}`)
      missingByTeacher.set(cs.teacher.id, entry)
    }
  }
  const missing = [...missingByTeacher.values()].sort((a, b) => b.classes.length - a.classes.length)
  const weekLabel = `Week ${week}${week === thisWeek ? " (this week)" : ""}`

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lesson Notes"
        description={`Each week's plan for every subject and class, ${termLabel(term)}. Teachers submit; the principal approves or returns with a comment.`}
        actions={
          <UrlSelect
            name="week"
            placeholder={`Week ${thisWeek} (this week)`}
            options={Array.from({ length: MAX_TERM_WEEKS }, (_, i) => ({
              value: String(i + 1),
              label: `Week ${i + 1}${i + 1 === thisWeek ? " (this week)" : ""}`,
            }))}
          />
        }
      />

      {reviewer ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat label={`Due · week ${week}`} value={counts.due} hint="subjects with a teacher" />
          <Stat label="Approved" value={counts.APPROVED} tone="green" />
          <Stat label="Waiting for review" value={waiting.length} tone="gold" hint="all weeks" />
          <Stat label="Not written" value={counts.MISSING} tone="maroon" hint={`${missing.length} teachers`} />
        </div>
      ) : null}

      {mine.length ? (
        <Card>
          <CardHeader>
            <CardTitle>My classes · {weekLabel}</CardTitle>
            <CardDescription>Write one note per class and subject. A returned note shows the principal&apos;s comment.</CardDescription>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Class and subject</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {mine.map((cs) => {
                const note = cs.lessonNotes[0]
                const status = NOTE_STATUS[note?.status ?? "MISSING"]
                return (
                  <TR key={cs.id}>
                    <TD>
                      <span className="font-medium">
                        {cs.classArm.name} · {cs.subject.name}
                      </span>
                      {note ? <span className="block text-xs text-muted-foreground">{note.topic}</span> : null}
                    </TD>
                    <TD>
                      <Badge variant={status.tone}>{status.label}</Badge>
                      {note?.status === "RETURNED" && note.reviewNote ? (
                        <span className="mt-1 block max-w-xs text-xs text-red-800">{note.reviewNote}</span>
                      ) : null}
                    </TD>
                    <TD className="text-right">
                      {!note ? (
                        <Button asChild size="sm">
                          <Link href={`/lesson-notes/write?cs=${cs.id}&week=${week}`}>Write note</Link>
                        </Button>
                      ) : note.status === "RETURNED" ? (
                        <Button asChild size="sm">
                          <Link href={`/lesson-notes/write?cs=${cs.id}&week=${week}`}>Revise</Link>
                        </Button>
                      ) : (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/lesson-notes/${note.id}`}>Open</Link>
                        </Button>
                      )}
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </Card>
      ) : !reviewer ? (
        <EmptyState title="No subjects assigned">
          You are not down to teach any class yet. The administrator assigns subjects under Classes.
        </EmptyState>
      ) : null}

      {reviewer ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Waiting for review</CardTitle>
              <CardDescription>Oldest first. Open a note to approve it or return it with a comment.</CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Note</TH>
                  <TH>Teacher</TH>
                  <TH>Submitted</TH>
                </TR>
              </THead>
              <TBody>
                {waiting.length === 0 ? <EmptyRow colSpan={3}>Nothing waiting. Every submitted note has been reviewed.</EmptyRow> : null}
                {waiting.map((n) => (
                  <TR key={n.id}>
                    <TD>
                      <Link href={`/lesson-notes/${n.id}`} className="font-medium text-secondary hover:underline">
                        {n.classSubject.classArm.name} · {n.classSubject.subject.name} · week {n.week}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{n.topic}</span>
                    </TD>
                    <TD className="text-sm">{n.classSubject.teacher?.user.name ?? "—"}</TD>
                    <TD className="whitespace-nowrap text-sm text-muted-foreground">{formatDate(n.updatedAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Not yet written · week {week}</CardTitle>
              <CardDescription>
                {missing.length ? "Teachers with notes outstanding, most first." : "Every teacher has written this week's notes."}
              </CardDescription>
            </CardHeader>
            <ul className="divide-y">
              {missing.slice(0, 12).map((t) => (
                <li key={t.name} className="px-4 py-3 text-sm sm:px-5">
                  <p className="flex items-center justify-between gap-2 font-medium">
                    {t.name}
                    <Badge variant="danger">{t.classes.length}</Badge>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t.classes.join(", ")}</p>
                </li>
              ))}
              {missing.length > 12 ? (
                <li className="px-4 py-3 text-sm text-muted-foreground sm:px-5">
                  and {missing.length - 12} more teachers, with {missing.slice(12).reduce((n, t) => n + t.classes.length, 0)} notes between
                  them.
                </li>
              ) : null}
            </ul>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
