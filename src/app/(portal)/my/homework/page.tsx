import type { Metadata } from "next"
import { CheckCircle2, Circle, ExternalLink } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { cn, formatDate, fullName, lagosToday, schoolDay } from "@/lib/utils"
import { toggleHomeworkDone } from "@/app/actions/homework"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm } from "@/components/forms/action-form"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Homework" }

const DAY_MS = 86_400_000

export default async function MyHomeworkPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const today = schoolDay(lagosToday())!
  const children = await prisma.student.findMany({
    where: { id: { in: ids }, status: "ACTIVE" },
    include: { classArm: true },
    orderBy: { firstName: "asc" },
  })
  const student = user.role === "STUDENT"

  const sections = await Promise.all(
    children.map(async (child) => {
      const items = child.classArmId
        ? await prisma.homework.findMany({
            where: { classSubject: { classArmId: child.classArmId }, dueOn: { gte: new Date(today.getTime() - 14 * DAY_MS) } },
            include: { classSubject: { include: { subject: true } }, done: { where: { studentId: child.id } } },
            orderBy: { dueOn: "asc" },
          })
        : []
      return { child, items }
    })
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Homework"
        description={
          student
            ? "Your homework for the next days and the past two weeks. Tick each one off when you finish it."
            : "Homework set for your children, and what they have ticked off as done."
        }
      />
      {sections.every((s) => s.items.length === 0) ? <EmptyState title="No homework at the moment" /> : null}
      {sections
        .filter((s) => s.items.length)
        .map(({ child, items }) => {
          const outstanding = items.filter((h) => !h.done.length && h.dueOn >= today).length
          const late = items.filter((h) => !h.done.length && h.dueOn < today).length
          return (
            <Card key={child.id}>
              <CardHeader>
                <CardTitle>{student ? "My homework" : fullName(child)}</CardTitle>
                <CardDescription>
                  {child.classArm?.name} · {outstanding} to do{late ? ` · ${late} past the due date` : ""}
                </CardDescription>
              </CardHeader>
              <ul className="divide-y border-t">
                {items.map((h) => {
                  const done = h.done.length > 0
                  const overdue = !done && h.dueOn < today
                  return (
                    <li key={h.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                      {student ? (
                        <ActionForm action={toggleHomeworkDone}>
                          <input type="hidden" name="homeworkId" value={h.id} />
                          <button
                            className="mt-0.5 rounded-full text-muted-foreground hover:text-emerald-600"
                            aria-label={done ? `Mark ${h.title} not done` : `Mark ${h.title} done`}
                          >
                            {done ? <CheckCircle2 className="h-6 w-6 text-emerald-600" /> : <Circle className="h-6 w-6" />}
                          </button>
                        </ActionForm>
                      ) : done ? (
                        <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-label="Done" />
                      ) : (
                        <Circle className="mt-0.5 h-6 w-6 shrink-0 text-muted-foreground" aria-label="Not done yet" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={cn("font-semibold", done ? "text-muted-foreground line-through" : "text-navy")}>{h.title}</p>
                          <Badge
                            variant={done ? "success" : overdue ? "danger" : h.dueOn.getTime() === today.getTime() ? "warning" : "muted"}
                          >
                            {done
                              ? "Done"
                              : overdue
                                ? `Was due ${formatDate(h.dueOn)}`
                                : h.dueOn.getTime() === today.getTime()
                                  ? "Due today"
                                  : `Due ${formatDate(h.dueOn)}`}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{h.classSubject.subject.name}</p>
                        <p className="mt-1 whitespace-pre-line text-sm">{h.details}</p>
                        {h.link ? (
                          <a
                            href={h.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-secondary underline underline-offset-2"
                          >
                            Open link <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )
        })}
    </div>
  )
}
