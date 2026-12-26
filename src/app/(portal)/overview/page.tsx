import type { Metadata } from "next"
import Link from "next/link"
import type { ClassLevel } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { CLASS_LEVELS, levelLabel } from "@/lib/options"
import { fullName, naira, now, startOfLagosDay } from "@/lib/utils"
import { ROLE_LABELS } from "@/lib/roles"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { Bars, Columns, SplitBars } from "@/components/charts/bars"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata: Metadata = { title: "School Overview" }

const DAY_MS = 86_400_000
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)
// Column labels are narrow on phones: ₦25.7M rather than ₦25,728,000.
const compactNaira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", notation: "compact", maximumFractionDigits: 1 })
const short = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" })

export default async function OverviewPage() {
  await requireCapability("overview.view")
  const term = await getCurrentTerm()
  const today = startOfLagosDay()
  const at = now()
  // Results: the latest term with published report cards. Attendance: the latest term with any register.
  const [resultsTerm, attendanceTerm] = await Promise.all([
    prisma.term.findFirst({
      where: { reports: { some: { status: "PUBLISHED" } } },
      include: { session: true },
      orderBy: [{ startsOn: "desc" }],
    }),
    prisma.term.findFirst({ where: { attendances: { some: {} } }, include: { session: true }, orderBy: [{ startsOn: "desc" }] }),
  ])
  const weeksAgo = new Date(today.getTime() - 7 * 8 * DAY_MS)

  const [enrolment, houses, fees, weekly, results, attendance, sick30, sickOpen, exeatsOut, exeatsWaiting, staff, onLeave] =
    await Promise.all([
      prisma.$queryRaw<{ level: ClassLevel; boarder: boolean; n: number }[]>`
      SELECT c.level, s."isBoarder" AS boarder, COUNT(*)::int AS n
      FROM "Student" s JOIN "ClassArm" c ON c.id = s."classArmId"
      WHERE s.status = 'ACTIVE' GROUP BY 1, 2`,
      prisma.house.findMany({ include: { _count: { select: { students: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" } }),
      term
        ? prisma.$queryRaw<{ level: ClassLevel; billed: bigint; paid: bigint }[]>`
          SELECT c.level, SUM(i."totalKobo")::bigint AS billed, SUM(i."paidKobo")::bigint AS paid
          FROM "Invoice" i JOIN "Student" s ON s.id = i."studentId" JOIN "ClassArm" c ON c.id = s."classArmId"
          WHERE i."termId" = ${term.id} AND i.status <> 'CANCELLED' GROUP BY 1`
        : [],
      prisma.$queryRaw<{ week: Date; kobo: bigint }[]>`
      SELECT date_trunc('week', ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos')::date AS week, SUM("amountKobo")::bigint AS kobo
      FROM "Payment" WHERE status = 'SUCCESS' AND "paidAt" >= ${weeksAgo} GROUP BY 1`,
      resultsTerm
        ? prisma.termReport.findMany({
            where: { termId: resultsTerm.id, status: "PUBLISHED" },
            select: {
              average: true,
              classArmName: true,
              student: { select: { id: true, firstName: true, lastName: true, otherNames: true } },
            },
          })
        : [],
      attendanceTerm
        ? prisma.$queryRaw<{ level: ClassLevel; total: number; present: number }[]>`
          SELECT c.level, COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE a.status IN ('PRESENT', 'LATE')))::int AS present
          FROM "Attendance" a JOIN "Student" s ON s.id = a."studentId" JOIN "ClassArm" c ON c.id = s."classArmId"
          WHERE a."termId" = ${attendanceTerm.id} GROUP BY 1`
        : [],
      prisma.sickBayVisit.count({ where: { seenAt: { gte: new Date(today.getTime() - 29 * DAY_MS) } } }),
      prisma.sickBayVisit.count({ where: { dischargedAt: null } }),
      prisma.exeat.findMany({ where: { status: "OUT" }, select: { returnBy: true } }),
      prisma.exeat.count({ where: { status: "REQUESTED" } }),
      prisma.user.groupBy({ by: ["role"], where: { isActive: true, role: { notIn: ["PARENT", "STUDENT"] } }, _count: true }),
      prisma.leaveRequest.count({ where: { status: "APPROVED", startsOn: { lte: today }, endsOn: { gte: today } } }),
    ])

  const count = (level: ClassLevel, boarder: boolean) => enrolment.find((e) => e.level === level && e.boarder === boarder)?.n ?? 0
  const students = enrolment.reduce((n, e) => n + e.n, 0)
  const boarders = enrolment.filter((e) => e.boarder).reduce((n, e) => n + e.n, 0)
  const staffCount = staff.reduce((n, s) => n + s._count, 0)

  const billed = fees.reduce((n, f) => n + Number(f.billed), 0)
  const paid = fees.reduce((n, f) => n + Number(f.paid), 0)

  // Eight Monday-to-Sunday weeks ending this week, including weeks with nothing paid.
  const thisMonday = new Date(today.getTime() + DAY_MS / 24)
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7))
  thisMonday.setUTCHours(0, 0, 0, 0)
  const byWeek = new Map(weekly.map((w) => [w.week.toISOString().slice(0, 10), Number(w.kobo)]))
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = new Date(thisMonday.getTime() - (7 - i) * 7 * DAY_MS)
    const kobo = byWeek.get(start.toISOString().slice(0, 10)) ?? 0
    return { label: i === 7 ? "This week" : short.format(start), value: kobo, display: compactNaira.format(kobo / 100) }
  })

  const levelOf = (armName: string) => CLASS_LEVELS.find((l) => armName.startsWith(levelLabel(l))) ?? null
  const byLevel = CLASS_LEVELS.map((level) => {
    const mine = results.filter((r) => levelOf(r.classArmName) === level)
    const best = mine.reduce<(typeof mine)[number] | null>((top, r) => (!top || r.average > top.average ? r : top), null)
    return {
      level,
      average: mine.length ? mine.reduce((n, r) => n + r.average, 0) / mine.length : 0,
      passed: mine.filter((r) => r.average >= 50).length,
      total: mine.length,
      best,
    }
  })
  const overallAverage = results.length ? results.reduce((n, r) => n + r.average, 0) / results.length : null
  const attTotal = attendance.reduce((n, a) => n + a.total, 0)
  const attPresent = attendance.reduce((n, a) => n + a.present, 0)
  const late = exeatsOut.filter((e) => e.returnBy < at).length

  return (
    <div className="space-y-6">
      <PageHeader title="School Overview" description="The whole school at a glance: enrolment, fees, results, attendance and welfare." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Students" value={students.toLocaleString()} hint={`${boarders} boarders · ${students - boarders} day`} />
        <Stat
          label="Fees collected"
          value={`${pct(paid, billed)}%`}
          hint={term ? `${naira(paid)} of ${naira(billed)}` : "No current term"}
          tone="green"
        />
        <Stat
          label="Attendance"
          value={attTotal ? `${pct(attPresent, attTotal)}%` : "—"}
          hint={attendanceTerm ? termLabel(attendanceTerm) : "No registers yet"}
          tone="gold"
        />
        <Stat
          label="Average result"
          value={overallAverage != null ? `${overallAverage.toFixed(1)}%` : "—"}
          hint={resultsTerm ? termLabel(resultsTerm) : "Nothing published yet"}
          tone="maroon"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Enrolment by year</CardTitle>
            <CardDescription>Active students in each year group.</CardDescription>
          </CardHeader>
          <CardContent>
            <SplitBars
              caption="Boarders and day students in each year group"
              names={["Boarders", "Day students"]}
              rows={CLASS_LEVELS.map((l) => ({ label: levelLabel(l), a: count(l, true), b: count(l, false) }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fees collected by year</CardTitle>
            <CardDescription>{term ? `Share of ${termLabel(term)} bills paid.` : "No current term."}</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              caption="Percentage of term fees collected in each year group"
              max={100}
              rows={CLASS_LEVELS.map((l) => {
                const f = fees.find((x) => x.level === l)
                const b = Number(f?.billed ?? 0)
                const p = Number(f?.paid ?? 0)
                return {
                  label: levelLabel(l),
                  value: pct(p, b),
                  display: `${pct(p, b)}%`,
                  hint: `${naira(p)} of ${naira(b)}, ${naira(b - p)} owed`,
                }
              })}
            />
            <Link href="/fees/reports" className="mt-4 inline-block text-sm font-semibold text-secondary hover:underline">
              Collections report
            </Link>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Money received each week</CardTitle>
            <CardDescription>All payments (fees, store and buttery top-ups), last eight weeks.</CardDescription>
          </CardHeader>
          <CardContent>
            <Columns caption="Total received in each of the last eight weeks" points={weeks} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Results by year</CardTitle>
            <CardDescription>
              {resultsTerm ? `Average and pass rate (50% and above), ${termLabel(resultsTerm)}.` : "No report cards published yet."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              caption="Average result in each year group"
              max={100}
              rows={byLevel.map((r) => ({
                label: levelLabel(r.level),
                value: r.average,
                display: r.total ? `${r.average.toFixed(1)}%` : "—",
                hint: r.total ? `${r.passed} of ${r.total} passed (${pct(r.passed, r.total)}%)` : "no results",
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Best in each year</CardTitle>
            <CardDescription>{resultsTerm ? termLabel(resultsTerm) : "No report cards published yet."}</CardDescription>
          </CardHeader>
          <ul className="divide-y border-t">
            {byLevel.map((r) => (
              <li key={r.level} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span className="w-14 shrink-0 font-semibold text-navy">{levelLabel(r.level)}</span>
                {r.best ? (
                  <>
                    <Link href={`/students/${r.best.student.id}`} className="min-w-0 flex-1 truncate text-secondary hover:underline">
                      {fullName(r.best.student)} <span className="text-muted-foreground">· {r.best.classArmName}</span>
                    </Link>
                    <span className="font-semibold tabular-nums">{r.best.average.toFixed(1)}%</span>
                  </>
                ) : (
                  <span className="flex-1 text-muted-foreground">—</span>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Attendance by year</CardTitle>
            <CardDescription>
              {attendanceTerm ? `Present or late on marked days, ${termLabel(attendanceTerm)}.` : "No registers yet."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              caption="Attendance rate in each year group"
              max={100}
              rows={CLASS_LEVELS.map((l) => {
                const a = attendance.find((x) => x.level === l)
                return {
                  label: levelLabel(l),
                  value: pct(a?.present ?? 0, a?.total ?? 0),
                  display: a ? `${pct(a.present, a.total)}%` : "—",
                }
              })}
            />
            <Link href="/attendance/summary" className="mt-4 inline-block text-sm font-semibold text-secondary hover:underline">
              Attendance summary
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Houses</CardTitle>
            <CardDescription>Active students in each house.</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              caption="Students in each house"
              rows={houses.map((h) => ({ label: h.name, value: h._count.students, display: String(h._count.students) }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Welfare</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <Link href="/sick-bay" className="rounded-md border p-3 hover:bg-muted/50">
              <p className="font-heading text-2xl font-bold text-navy">{sick30}</p>
              <p className="text-muted-foreground">sick bay visits in 30 days</p>
            </Link>
            <Link href="/sick-bay" className="rounded-md border p-3 hover:bg-muted/50">
              <p className="font-heading text-2xl font-bold text-navy">{sickOpen}</p>
              <p className="text-muted-foreground">in the sick bay or hospital now</p>
            </Link>
            <Link href="/exeats" className="rounded-md border p-3 hover:bg-muted/50">
              <p className="font-heading text-2xl font-bold text-navy">{exeatsOut.length}</p>
              <p className="text-muted-foreground">boarders out on exeat{late ? `, ${late} late` : ""}</p>
            </Link>
            <Link href="/exeats" className="rounded-md border p-3 hover:bg-muted/50">
              <p className="font-heading text-2xl font-bold text-navy">{exeatsWaiting}</p>
              <p className="text-muted-foreground">exeat requests waiting</p>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Staff</CardTitle>
            <CardDescription>
              {staffCount} active staff logins
              {onLeave ? (
                <>
                  {" · "}
                  <Link href="/leave" className="text-secondary underline underline-offset-2">
                    {onLeave} on leave today
                  </Link>
                </>
              ) : null}
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              caption="Active staff by role"
              rows={[...staff]
                .sort((a, b) => b._count - a._count)
                .map((s) => ({ label: ROLE_LABELS[s.role], value: s._count, display: String(s._count) }))}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
