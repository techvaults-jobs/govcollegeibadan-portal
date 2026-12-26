import type { Metadata } from "next"
import Link from "next/link"
import { Pencil, Trash2 } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/options"
import { classSlots, lagosWeekday, listPeriods, teacherSlots } from "@/lib/timetable"
import { saveTimetable, savePeriod, deletePeriod } from "@/app/actions/timetable"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { UrlSelect } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { WeekView, type LessonMap } from "@/components/timetable/week-view"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Timetable" }

type Params = { class?: string; edit?: string; view?: string }

export default async function TimetablePage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireCapability("timetable.view")
  const params = await searchParams
  const manage = can(user.role, "timetable.manage")
  const [periods, arms] = await Promise.all([listPeriods(), prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] })])
  const today = lagosWeekday()
  const lessonPeriods = periods.filter((p) => !p.isBreak)
  const arm = arms.find((a) => a.id === params.class)
  const mine = !arm && user.staffId && params.view !== "classes" ? await teacherSlots(user.staffId) : []
  const showMine = !arm && mine.length > 0

  const picker = (
    <div className="flex flex-wrap items-center gap-2">
      <UrlSelect name="class" placeholder="Choose a class" options={arms.map((a) => ({ value: a.id, label: a.name }))} />
      {arm && manage ? (
        params.edit ? (
          <Button asChild variant="outline">
            <Link href={`/timetable?class=${arm.id}`}>Done editing</Link>
          </Button>
        ) : (
          <Button asChild>
            <Link href={`/timetable?class=${arm.id}&edit=1`}>
              <Pencil /> Edit timetable
            </Link>
          </Button>
        )
      ) : null}
      {showMine ? (
        <Button asChild variant="link">
          <Link href="/timetable?view=classes">All classes</Link>
        </Button>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title={arm ? `Timetable · ${arm.name}` : showMine ? "My timetable" : "Timetable"}
        description={
          showMine
            ? "Your lessons across every class this week. Choose a class to see its full timetable."
            : "The weekly lessons for each class. A teacher can never be timetabled in two classes at once."
        }
      />
      {picker}

      {periods.length === 0 ? (
        <EmptyState title="No bell schedule yet">
          {manage
            ? "Add the school's periods and breaks below, then build each class's week."
            : "The principal has not set the periods yet."}
        </EmptyState>
      ) : arm ? (
        params.edit && manage ? (
          <Editor armId={arm.id} armName={arm.name} periods={lessonPeriods} />
        ) : (
          <ClassWeek armId={arm.id} periods={periods} today={today} />
        )
      ) : showMine ? (
        <Card>
          <CardContent className="p-3 sm:p-4">
            <WeekView
              periods={periods}
              today={today}
              lessons={
                new Map(
                  mine.map((s) => [`${s.day}:${s.periodId}`, { title: s.classSubject.subject.name, detail: s.classArm.name }])
                ) as LessonMap
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Coverage arms={arms} lessonsPerWeek={lessonPeriods.length * WEEKDAYS.length} manage={manage} />
      )}

      {manage && !params.edit ? <BellSchedule periods={periods} /> : null}
    </div>
  )
}

async function ClassWeek({
  armId,
  periods,
  today,
}: {
  armId: string
  periods: Awaited<ReturnType<typeof listPeriods>>
  today: ReturnType<typeof lagosWeekday>
}) {
  const slots = await classSlots(armId)
  if (slots.length === 0) return <EmptyState title="Nothing timetabled for this class yet" />
  const lessons: LessonMap = new Map(
    slots.map((s) => [
      `${s.day}:${s.periodId}`,
      { title: s.classSubject.subject.name, detail: [s.classSubject.teacher?.user.name, s.room].filter(Boolean).join(" · ") || undefined },
    ])
  )
  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <WeekView periods={periods} lessons={lessons} today={today} />
      </CardContent>
    </Card>
  )
}

async function Editor({ armId, armName, periods }: { armId: string; armName: string; periods: Awaited<ReturnType<typeof listPeriods>> }) {
  const [offerings, slots] = await Promise.all([
    prisma.classSubject.findMany({
      where: { classArmId: armId },
      include: { subject: true, teacher: { include: { user: true } } },
      orderBy: { subject: { name: "asc" } },
    }),
    classSlots(armId),
  ])
  const current = new Map(slots.map((s) => [`${s.day}:${s.periodId}`, s.classSubjectId]))
  const weekly = new Map<string, number>()
  for (const s of slots) weekly.set(s.classSubjectId, (weekly.get(s.classSubjectId) ?? 0) + 1)

  return (
    <div className="space-y-4">
      <ActionForm action={saveTimetable} className="space-y-4" key={slots.map((s) => s.id).join()}>
        <input type="hidden" name="classArmId" value={armId} />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {WEEKDAYS.map((day) => (
            <Card key={day}>
              <CardHeader className="py-3">
                <CardTitle className="text-base">{WEEKDAY_LABELS[day]}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                {periods.map((p) => (
                  <Field key={p.id} label={`${p.name} · ${p.startsAt}`} htmlFor={`slot-${day}-${p.id}`}>
                    <Select id={`slot-${day}-${p.id}`} name={`slot:${day}:${p.id}`} defaultValue={current.get(`${day}:${p.id}`) ?? ""}>
                      <option value="">Free</option>
                      {offerings.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.subject.name}
                          {o.teacher ? ` · ${o.teacher.user.name}` : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card/95 p-3 shadow-md backdrop-blur lg:bottom-4">
          <p className="text-sm text-muted-foreground">Saving replaces {armName}&apos;s whole week. Teacher clashes are refused.</p>
          <SubmitButton className="max-sm:w-full">Save timetable</SubmitButton>
        </div>
      </ActionForm>
      <Card>
        <CardHeader>
          <CardTitle>Lessons a week by subject</CardTitle>
          <CardDescription>As last saved. Subjects without a teacher are shown so they can be assigned under Classes.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {offerings.map((o) => (
            <Badge key={o.id} variant={weekly.get(o.id) ? "default" : o.teacher ? "muted" : "warning"}>
              {o.subject.name}: {weekly.get(o.id) ?? 0}
              {o.teacher ? "" : " · no teacher"}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

async function Coverage({
  arms,
  lessonsPerWeek,
  manage,
}: {
  arms: { id: string; name: string }[]
  lessonsPerWeek: number
  manage: boolean
}) {
  const counts = await prisma.timetableSlot.groupBy({ by: ["classArmId"], _count: true })
  const count = new Map(counts.map((c) => [c.classArmId, c._count]))
  const done = arms.filter((a) => (count.get(a.id) ?? 0) > 0).length
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Classes timetabled" value={`${done} of ${arms.length}`} tone="gold" />
        <Stat label="Lesson periods a week" value={lessonsPerWeek} />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Class</TH>
              <TH className="text-right">Lessons a week</TH>
              <TH className="text-right">Free periods</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {arms.length === 0 ? <EmptyRow colSpan={4}>No classes yet.</EmptyRow> : null}
            {arms.map((a) => {
              const n = count.get(a.id) ?? 0
              return (
                <TR key={a.id}>
                  <TD className="font-medium">{a.name}</TD>
                  <TD className="text-right">{n}</TD>
                  <TD className="text-right text-muted-foreground">{Math.max(0, lessonsPerWeek - n)}</TD>
                  <TD className="text-right">
                    <Link
                      href={`/timetable?class=${a.id}${manage && n === 0 ? "&edit=1" : ""}`}
                      className="text-sm font-semibold text-secondary hover:underline"
                    >
                      {n ? "View" : manage ? "Build" : "View"}
                    </Link>
                  </TD>
                </TR>
              )
            })}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}

function BellSchedule({ periods }: { periods: Awaited<ReturnType<typeof listPeriods>> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Bell schedule</CardTitle>
        <CardDescription>The same periods and breaks every weekday, in Lagos time.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ul className="divide-y rounded-md border">
          {periods.length === 0 ? <li className="px-4 py-6 text-center text-sm text-muted-foreground">No periods yet.</li> : null}
          {periods.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="w-28 shrink-0 tabular-nums text-muted-foreground">
                {p.startsAt}–{p.endsAt}
              </span>
              <span className={p.isBreak ? "flex-1 font-semibold uppercase tracking-wide text-muted-foreground" : "flex-1 font-medium"}>
                {p.name}
              </span>
              <ActionForm action={deletePeriod} confirm={`Remove ${p.name} from the bell schedule?`}>
                <input type="hidden" name="id" value={p.id} />
                <button
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                  aria-label={`Remove ${p.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </ActionForm>
            </li>
          ))}
        </ul>
        <ActionForm action={savePeriod} resetOnSuccess className="flex flex-col gap-3">
          <Field label="Name" htmlFor="period-name">
            <Input id="period-name" name="name" placeholder="Period 9, or Long break" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="period-start">
              <Input id="period-start" name="startsAt" type="time" required />
            </Field>
            <Field label="Ends" htmlFor="period-end">
              <Input id="period-end" name="endsAt" type="time" required />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isBreak" className="h-4 w-4 rounded border-input" /> This is a break (no lessons)
          </label>
          <SubmitButton variant="outline">Add period</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  )
}
