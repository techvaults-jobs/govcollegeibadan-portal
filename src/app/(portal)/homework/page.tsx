import type { Metadata } from "next"
import { Trash2, Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"
import { setHomework, deleteHomework } from "@/app/actions/homework"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Combobox } from "@/components/ui/combobox"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Homework" }

const DAY_MS = 86_400_000

export default async function HomeworkPage() {
  const user = await requireCapability("homework.set")
  const everyone = can(user.role, "scores.any")
  const today = schoolDay(lagosToday())!
  const offerings = await prisma.classSubject.findMany({
    where: everyone ? {} : { teacherId: user.staffId ?? "__none__" },
    include: { classArm: true, subject: true },
    orderBy: [{ classArm: { level: "asc" } }, { classArm: { arm: "asc" } }, { subject: { name: "asc" } }],
  })
  const set = await prisma.homework.findMany({
    where: { ...(everyone ? {} : { setById: user.id }), dueOn: { gte: new Date(today.getTime() - 14 * DAY_MS) } },
    include: { classSubject: { include: { classArm: true, subject: true } }, _count: { select: { done: true } } },
    orderBy: { dueOn: "asc" },
    take: 100,
  })
  const sizes = await prisma.student.groupBy({
    by: ["classArmId"],
    where: { status: "ACTIVE", classArmId: { in: [...new Set(set.map((h) => h.classSubject.classArmId))] } },
    _count: true,
  })
  const size = (armId: string) => sizes.find((s) => s.classArmId === armId)?._count ?? 0
  const upcoming = set.filter((h) => h.dueOn >= today)
  const past = set.filter((h) => h.dueOn < today).reverse()

  const item = (h: (typeof set)[number]) => {
    const total = size(h.classSubject.classArmId)
    const pct = total ? Math.round((h._count.done / total) * 100) : 0
    return (
      <li key={h.id} className="space-y-2 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-navy">{h.title}</p>
            <p className="text-xs text-muted-foreground">
              {h.classSubject.classArm.name} · {h.classSubject.subject.name} · due {formatDate(h.dueOn)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={pct === 100 ? "success" : "muted"}>
              {h._count.done} of {total} done
            </Badge>
            <ActionForm action={deleteHomework} confirm={`Remove “${h.title}”? Students will no longer see it.`}>
              <input type="hidden" name="homeworkId" value={h.id} />
              <button
                className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                aria-label={`Remove ${h.title}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </ActionForm>
          </div>
        </div>
        <p className="line-clamp-2 text-sm text-muted-foreground">{h.details}</p>
        <div className="h-1.5 rounded-full bg-muted" aria-hidden>
          <div className="h-1.5 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </div>
      </li>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Homework"
        description="Set homework for the classes you teach. Students are told at once, tick it off when done, and parents can see it."
        actions={
          <JumpButton target="set-homework">
            <Plus /> Set homework
          </JumpButton>
        }
      />
      {offerings.length === 0 ? (
        <EmptyState title="No subjects assigned to you">
          Homework is set for the classes and subjects you teach. Ask the principal to assign them under Classes.
        </EmptyState>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="min-w-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Due soon</CardTitle>
              </CardHeader>
              <ul className="divide-y border-t">
                {upcoming.length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted-foreground">Nothing due. Set some homework.</li>
                ) : null}
                {upcoming.map(item)}
              </ul>
            </Card>
            {past.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Past two weeks</CardTitle>
                </CardHeader>
                <ul className="divide-y border-t">{past.map(item)}</ul>
              </Card>
            ) : null}
          </div>
          <Card id="set-homework" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Set homework</CardTitle>
              <CardDescription>The class&apos;s students get a notification straight away.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={setHomework} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Class and subject" htmlFor="classSubjectId">
                  <Combobox
                    id="classSubjectId"
                    name="classSubjectId"
                    required
                    placeholder="e.g. JSS 1A Mathematics"
                    options={offerings.map((o) => ({ value: o.id, label: `${o.classArm.name} · ${o.subject.name}` }))}
                  />
                </Field>
                <Field label="Title" htmlFor="hw-title">
                  <Input id="hw-title" name="title" maxLength={120} placeholder="Exercise 4B, questions 1–10" required />
                </Field>
                <Field label="Instructions" htmlFor="hw-details">
                  <Textarea
                    id="hw-details"
                    name="details"
                    rows={4}
                    maxLength={2000}
                    placeholder="Show your working. Bring your exercise book on Friday."
                    required
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Due" htmlFor="hw-due">
                    <Input
                      id="hw-due"
                      name="dueOn"
                      type="date"
                      min={today.toISOString().slice(0, 10)}
                      defaultValue={new Date(today.getTime() + 2 * DAY_MS).toISOString().slice(0, 10)}
                      required
                    />
                  </Field>
                  <Field label="Link (optional)" htmlFor="hw-link">
                    <Input id="hw-link" name="link" type="url" placeholder="https://" maxLength={500} />
                  </Field>
                </div>
                <SubmitButton>Set homework</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
