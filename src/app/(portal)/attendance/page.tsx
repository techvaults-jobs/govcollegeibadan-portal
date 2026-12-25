import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName, lagosToday, schoolDay, formatDate } from "@/lib/utils"
import { getCurrentTerm } from "@/lib/terms"
import { saveAttendance } from "@/app/actions/attendance"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { UrlSelect } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { DatePicker } from "@/components/forms/date-picker"
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Attendance" }

const OPTIONS = [
  {
    value: "PRESENT",
    label: "Present",
    short: "P",
    on: "peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:border-emerald-600",
  },
  { value: "LATE", label: "Late", short: "L", on: "peer-checked:bg-amber-500 peer-checked:text-white peer-checked:border-amber-500" },
  { value: "ABSENT", label: "Absent", short: "A", on: "peer-checked:bg-maroon peer-checked:text-white peer-checked:border-maroon" },
  { value: "EXCUSED", label: "Excused", short: "E", on: "peer-checked:bg-navy peer-checked:text-white peer-checked:border-navy" },
]

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ class?: string; date?: string }> }) {
  const user = await requireCapability("attendance.mark")
  const params = await searchParams
  const term = await getCurrentTerm()
  if (!term) return <EmptyState title="No current term">Set the current term under Sessions &amp; Terms first.</EmptyState>
  const isPrincipal = can(user.role, "results.publish")

  const arms = await prisma.classArm.findMany({
    where: isPrincipal ? {} : { formTeacherId: user.staffId ?? "__none__" },
    orderBy: [{ level: "asc" }, { arm: "asc" }],
  })
  const header = <PageHeader title="Attendance" description="The daily class register. Days present on report cards are counted from it." />
  if (arms.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="You are not a form teacher">Only form teachers and the principal keep class registers.</EmptyState>
      </div>
    )

  const arm = arms.find((a) => a.id === params.class) ?? (arms.length === 1 ? arms[0] : undefined)
  const today = lagosToday()
  const dayText = schoolDay(params.date) && params.date! <= today ? params.date! : today
  const day = schoolDay(dayText)!

  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <UrlSelect name="class" placeholder="Choose class" options={arms.map((a) => ({ value: a.id, label: a.name }))} />
      {arm ? <DatePicker name="date" value={dayText} max={today} /> : null}
    </div>
  )
  if (!arm)
    return (
      <div className="space-y-6">
        {header}
        {filters}
      </div>
    )

  const [students, marks, summary] = await Promise.all([
    prisma.student.findMany({ where: { classArmId: arm.id, status: "ACTIVE" }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    prisma.attendance.findMany({ where: { date: day, student: { classArmId: arm.id } } }),
    prisma.attendance.groupBy({ by: ["studentId", "status"], where: { termId: term.id, student: { classArmId: arm.id } }, _count: true }),
  ])
  const markOf = new Map(marks.map((m) => [m.studentId, m.status]))
  const count = (studentId: string, status: string) => summary.find((s) => s.studentId === studentId && s.status === status)?._count ?? 0
  const daysMarked = await prisma.attendance.findMany({
    where: { termId: term.id, student: { classArmId: arm.id } },
    distinct: ["date"],
    select: { date: true },
  })
  const taken = marks.length > 0

  return (
    <div className="space-y-6">
      {header}
      {filters}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Stat label="Students" value={students.length} />
        <Stat
          label="Days marked this term"
          value={daysMarked.length}
          hint={term.daysOpened ? `of ${term.daysOpened} school days` : undefined}
          tone="gold"
        />
        <Stat
          label="Present today"
          value={taken ? marks.filter((m) => m.status === "PRESENT" || m.status === "LATE").length : "—"}
          tone="green"
        />
        <Stat label="Absent today" value={taken ? marks.filter((m) => m.status === "ABSENT").length : "—"} tone="maroon" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {arm.name} · {formatDate(day)}
          </CardTitle>
          <CardDescription>
            {taken ? "Already marked. Change anyone and save again." : "Everyone starts as present. Tap the students who are not."}
          </CardDescription>
        </CardHeader>
        <ActionForm action={saveAttendance} key={`${arm.id}:${dayText}`}>
          <input type="hidden" name="classArmId" value={arm.id} />
          <input type="hidden" name="termId" value={term.id} />
          <input type="hidden" name="date" value={dayText} />
          <ul className="divide-y border-t">
            {students.length === 0 ? (
              <li className="px-5 py-8 text-center text-sm text-muted-foreground">No students in this class.</li>
            ) : null}
            {students.map((s, i) => {
              const current = markOf.get(s.id) ?? "PRESENT"
              return (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      <span className="mr-2 text-xs text-muted-foreground">{i + 1}.</span>
                      {fullName(s)}
                    </p>
                    <p className="text-xs text-muted-foreground">{s.admissionNo}</p>
                  </div>
                  <fieldset className="grid grid-cols-4 gap-1.5 sm:flex" aria-label={`Attendance for ${fullName(s)}`}>
                    {OPTIONS.map((o) => (
                      <label key={o.value} className="cursor-pointer">
                        <input
                          type="radio"
                          name={`status_${s.id}`}
                          value={o.value}
                          defaultChecked={current === o.value}
                          className="peer sr-only"
                        />
                        <span
                          className={`flex h-10 items-center justify-center rounded-md border px-3 text-sm font-semibold text-muted-foreground transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${o.on}`}
                        >
                          <span className="sm:hidden">{o.short}</span>
                          <span className="hidden sm:inline">{o.label}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                </li>
              )
            })}
          </ul>
          {students.length ? (
            <div className="sticky bottom-20 z-10 border-t bg-card/95 p-4 backdrop-blur lg:bottom-0">
              <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Saving register…">
                Save register
              </SubmitButton>
            </div>
          ) : null}
        </ActionForm>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>This term so far</CardTitle>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Student</TH>
              <TH className="text-right">Present</TH>
              <TH className="text-right">Late</TH>
              <TH className="text-right">Absent</TH>
              <TH className="text-right">Excused</TH>
            </TR>
          </THead>
          <TBody>
            {students.length === 0 ? <EmptyRow colSpan={5}>No students.</EmptyRow> : null}
            {students.map((s) => (
              <TR key={s.id}>
                <TD className="font-medium">{fullName(s)}</TD>
                <TD className="text-right">{count(s.id, "PRESENT")}</TD>
                <TD className="text-right">{count(s.id, "LATE")}</TD>
                <TD className={`text-right ${count(s.id, "ABSENT") >= 5 ? "font-semibold text-maroon" : ""}`}>{count(s.id, "ABSENT")}</TD>
                <TD className="text-right">{count(s.id, "EXCUSED")}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}
