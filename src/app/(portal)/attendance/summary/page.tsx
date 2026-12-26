import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDate, fullName, lagosToday, schoolDay } from "@/lib/utils"
import { termLabel } from "@/lib/terms"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { DatePicker } from "@/components/forms/date-picker"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Attendance Summary" }

/** Below this share of marked days present (or late), a student is listed for follow-up. */
const FOLLOW_UP_BELOW = 0.9
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

type Row = { classArmId: string | null; total: number; present: number; absent: number; late: number; excused: number; days: number }

export default async function AttendanceSummaryPage({ searchParams }: { searchParams: Promise<{ term?: string; date?: string }> }) {
  const user = await requireCapability("attendance.mark")
  const params = await searchParams
  const term = await resolveTerm(params.term)
  if (!term) return <EmptyState title="No term yet">Set up a session and its terms first.</EmptyState>
  const everyone = can(user.role, "results.publish")

  const arms = await prisma.classArm.findMany({
    where: everyone ? {} : { formTeacherId: user.staffId ?? "__none__" },
    include: { formTeacher: { include: { user: true } } },
    orderBy: [{ level: "asc" }, { arm: "asc" }],
  })
  const header = (
    <PageHeader
      back={{ href: "/attendance", label: "Take the register" }}
      title="Attendance Summary"
      description={
        everyone
          ? "Which registers are taken, how each class attends, and who needs following up."
          : "How your classes attend, and who needs following up."
      }
    />
  )
  if (arms.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="You are not a form teacher">Summaries cover the classes whose register you keep.</EmptyState>
      </div>
    )
  const armIds = arms.map((a) => a.id)
  const today = lagosToday()
  // A finished term opens on its last day, not on a today it never reached.
  const termLast = term.endsOn && term.endsOn.toISOString().slice(0, 10) < today ? term.endsOn.toISOString().slice(0, 10) : today
  const dayText = schoolDay(params.date) && params.date! <= today ? params.date! : termLast
  const day = schoolDay(dayText)!

  const [roll, marksToday, byClass, trend, byStudent] = await Promise.all([
    prisma.student.groupBy({ by: ["classArmId"], where: { status: "ACTIVE", classArmId: { in: armIds } }, _count: true }),
    prisma.attendance.findMany({
      where: { date: day, student: { classArmId: { in: armIds } } },
      select: { status: true, student: { select: { classArmId: true } } },
    }),
    prisma.$queryRaw<Row[]>`
      SELECT s."classArmId", COUNT(*)::int AS total,
             (COUNT(*) FILTER (WHERE a.status IN ('PRESENT', 'LATE')))::int AS present,
             (COUNT(*) FILTER (WHERE a.status = 'ABSENT'))::int AS absent,
             (COUNT(*) FILTER (WHERE a.status = 'LATE'))::int AS late,
             (COUNT(*) FILTER (WHERE a.status = 'EXCUSED'))::int AS excused,
             COUNT(DISTINCT a.date)::int AS days
      FROM "Attendance" a JOIN "Student" s ON s.id = a."studentId"
      WHERE a."termId" = ${term.id}
      GROUP BY s."classArmId"`,
    prisma.$queryRaw<{ date: Date; total: number; present: number; classArmId: string | null }[]>`
      SELECT a.date, s."classArmId", COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE a.status IN ('PRESENT', 'LATE')))::int AS present
      FROM "Attendance" a JOIN "Student" s ON s.id = a."studentId"
      WHERE a."termId" = ${term.id}
      GROUP BY a.date, s."classArmId"`,
    prisma.$queryRaw<{ studentId: string; total: number; present: number; absent: number; late: number }[]>`
      SELECT "studentId", COUNT(*)::int AS total,
             (COUNT(*) FILTER (WHERE status IN ('PRESENT', 'LATE')))::int AS present,
             (COUNT(*) FILTER (WHERE status = 'ABSENT'))::int AS absent,
             (COUNT(*) FILTER (WHERE status = 'LATE'))::int AS late
      FROM "Attendance"
      WHERE "termId" = ${term.id}
      GROUP BY "studentId"
      HAVING COUNT(*) >= 3 AND (COUNT(*) FILTER (WHERE status IN ('PRESENT', 'LATE')))::float / COUNT(*) < ${FOLLOW_UP_BELOW}`,
  ])

  const allowed = new Set(armIds)
  const rollOf = new Map(roll.map((r) => [r.classArmId, r._count]))
  const today_ = (armId: string) => {
    const marks = marksToday.filter((m) => m.student.classArmId === armId)
    return {
      taken: marks.length > 0,
      present: marks.filter((m) => m.status === "PRESENT" || m.status === "LATE").length,
      absent: marks.filter((m) => m.status === "ABSENT").length,
      late: marks.filter((m) => m.status === "LATE").length,
    }
  }
  const classRow = new Map(byClass.filter((r) => r.classArmId && allowed.has(r.classArmId)).map((r) => [r.classArmId!, r]))
  const termTotals = [...classRow.values()].reduce((t, r) => ({ total: t.total + r.total, present: t.present + r.present }), {
    total: 0,
    present: 0,
  })

  const perDay = new Map<string, { total: number; present: number }>()
  for (const r of trend) {
    if (!r.classArmId || !allowed.has(r.classArmId)) continue
    const key = r.date.toISOString().slice(0, 10)
    const d = perDay.get(key) ?? { total: 0, present: 0 }
    perDay.set(key, { total: d.total + r.total, present: d.present + r.present })
  }
  const recentDays = [...perDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 15)

  const followUpStudents = byStudent.length
    ? await prisma.student.findMany({
        where: { id: { in: byStudent.map((s) => s.studentId) }, classArmId: { in: armIds }, status: "ACTIVE" },
        include: { classArm: true },
      })
    : []
  const followUp = followUpStudents
    .map((student) => ({ student, ...byStudent.find((s) => s.studentId === student.id)! }))
    .sort((a, b) => a.present / a.total - b.present / b.total)
    .slice(0, 40)

  const takenCount = arms.filter((a) => today_(a.id).taken).length
  const presentToday = arms.reduce((sum, a) => sum + today_(a.id).present, 0)
  const absentToday = arms.reduce((sum, a) => sum + today_(a.id).absent, 0)

  return (
    <div className="space-y-6">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        <TermSelect />
        <DatePicker name="date" value={dayText} max={today} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          label={dayText === today ? "Registers taken today" : `Registers taken ${formatDate(day)}`}
          value={`${takenCount} of ${arms.length}`}
          tone="gold"
        />
        <Stat label="Present" value={presentToday} hint={dayText === today ? "today, including late" : formatDate(day)} tone="green" />
        <Stat label="Absent" value={absentToday} hint={dayText === today ? "today" : formatDate(day)} tone="maroon" />
        <Stat
          label={`Attendance, ${termLabel(term)}`}
          value={`${pct(termTotals.present, termTotals.total)}%`}
          hint={`${perDay.size} days marked`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registers · {formatDate(day)}</CardTitle>
          <CardDescription>Classes still to be marked are listed first.</CardDescription>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Class</TH>
              <TH>Form teacher</TH>
              <TH>Register</TH>
              <TH className="text-right">Present</TH>
              <TH className="text-right">Absent</TH>
              <TH className="text-right">Late</TH>
              <TH className="text-right">Term attendance</TH>
            </TR>
          </THead>
          <TBody>
            {[...arms]
              .sort((a, b) => Number(today_(a.id).taken) - Number(today_(b.id).taken))
              .map((a) => {
                const t = today_(a.id)
                const r = classRow.get(a.id)
                return (
                  <TR key={a.id}>
                    <TD className="font-medium">
                      <Link href={`/attendance?class=${a.id}&date=${dayText}`} className="text-secondary hover:underline">
                        {a.name}
                      </Link>
                    </TD>
                    <TD className="text-muted-foreground">{a.formTeacher?.user.name ?? "Not set"}</TD>
                    <TD>{t.taken ? <Badge variant="success">Taken</Badge> : <Badge variant="warning">Not taken</Badge>}</TD>
                    <TD className="text-right">{t.taken ? `${t.present} / ${rollOf.get(a.id) ?? 0}` : "—"}</TD>
                    <TD className="text-right text-maroon">{t.taken ? t.absent : "—"}</TD>
                    <TD className="text-right">{t.taken ? t.late : "—"}</TD>
                    <TD className="text-right font-semibold">{r ? `${pct(r.present, r.total)}%` : "—"}</TD>
                  </TR>
                )
              })}
          </TBody>
        </Table>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Students to follow up</CardTitle>
            <CardDescription>
              Present on fewer than {Math.round(FOLLOW_UP_BELOW * 100)}% of marked days this term (at least 3 days marked). Late counts as
              present.
            </CardDescription>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Student</TH>
                <TH>Class</TH>
                <TH className="text-right">Absent</TH>
                <TH className="text-right">Late</TH>
                <TH className="text-right">Attendance</TH>
              </TR>
            </THead>
            <TBody>
              {followUp.length === 0 ? (
                <EmptyRow colSpan={5}>No one is below {Math.round(FOLLOW_UP_BELOW * 100)}%. Good attendance all round.</EmptyRow>
              ) : null}
              {followUp.map((f) => (
                <TR key={f.student.id}>
                  <TD>
                    <Link href={`/students/${f.student.id}`} className="font-medium text-secondary hover:underline">
                      {fullName(f.student)}
                    </Link>
                    <p className="text-xs text-muted-foreground">{f.student.admissionNo}</p>
                  </TD>
                  <TD>{f.student.classArm?.name ?? "—"}</TD>
                  <TD className="text-right text-maroon">{f.absent}</TD>
                  <TD className="text-right">{f.late}</TD>
                  <TD className="text-right font-semibold">
                    {pct(f.present, f.total)}% <span className="text-xs font-normal text-muted-foreground">of {f.total}</span>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent days</CardTitle>
            <CardDescription>Share of marked students present each day.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {recentDays.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No registers this term yet.</p> : null}
            {recentDays.map(([date, d]) => {
              const rate = pct(d.present, d.total)
              return (
                <div key={date} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
                  <span className="text-muted-foreground">{formatDate(new Date(`${date}T12:00:00Z`))}</span>
                  <span className="h-3 rounded-sm bg-muted">
                    <span className={`block h-3 rounded-sm ${rate < 90 ? "bg-maroon" : "bg-emerald-600"}`} style={{ width: `${rate}%` }} />
                  </span>
                  <span className="text-right font-medium tabular-nums">{rate}%</span>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
