import type { Metadata } from "next"
import Link from "next/link"
import { AlertTriangle, BedDouble, CreditCard, GraduationCap, Receipt, ShoppingCart, Users, Wallet } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireUser, familyStudentIds, type CurrentUser } from "@/lib/session"
import { getCurrentTerm, TERM_LABELS } from "@/lib/terms"
import { can } from "@/lib/roles"
import {
  formatDate,
  formatDateTime,
  fullName,
  isOverdue,
  lagosToday,
  naira,
  ordinal,
  schoolDay,
  startOfLagosDay,
  readableOn,
} from "@/lib/utils"
import { lagosClock, lagosWeekday, listPeriods, teacherSlots } from "@/lib/timetable"
import { calendarEntries, CATEGORY_LABELS } from "@/lib/calendar"
import { SetupChecklist } from "@/components/dashboard/setup-checklist"
import {
  BoardingDashboard,
  ButteryDashboard,
  LibraryDashboard,
  NurseDashboard,
  SecurityDashboard,
  StoreDashboard,
} from "@/components/dashboard/role-dashboards"
import { Avatar } from "@/components/ui/avatar"
import { photoUrl, photoVersions } from "@/lib/photos"
import { PageHeader, Stat, EmptyState } from "@/components/layout/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Dashboard" }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser()
  const { denied } = await searchParams
  const firstName = user.name.replace(/^(Mr|Mrs|Ms|Miss|Dr|Chief|Prof|Engr)\.?\s+/i, "").split(" ")[0]
  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting()}, ${firstName}`} description="Here is what needs your attention today." />
      {denied ? (
        <p className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4" /> That page is not part of your role, so you were brought back here.
        </p>
      ) : null}
      <SetupChecklist role={user.role} />
      {user.role === "PARENT" || user.role === "STUDENT" ? (
        <>
          <FamilyDashboard user={user} />
          <div className="grid gap-6 lg:grid-cols-2">
            <Announcements user={user} />
            <ComingUp role={user.role} />
          </div>
        </>
      ) : user.role === "STORE_KEEPER" ? (
        <StoreDashboard aside={<Aside user={user} />} />
      ) : user.role === "BUTTERY_OPERATOR" ? (
        <ButteryDashboard aside={<Aside user={user} />} />
      ) : user.role === "LIBRARIAN" ? (
        <LibraryDashboard aside={<Aside user={user} />} />
      ) : user.role === "SECURITY" ? (
        <SecurityDashboard aside={<Aside user={user} />} />
      ) : user.role === "NURSE" ? (
        <NurseDashboard aside={<Aside user={user} />} />
      ) : user.role === "HOUSE_MASTER" ? (
        <BoardingDashboard staffId={user.staffId} aside={<Aside user={user} />} />
      ) : (
        <StaffDashboard
          user={user}
          aside={
            <>
              <Announcements user={user} />
              <ComingUp role={user.role} />
            </>
          }
        />
      )}
    </div>
  )
}

/** The side column for the store, buttery and boarding dashboards. */
function Aside({ user }: { user: CurrentUser }) {
  return (
    <>
      <Announcements user={user} />
      <ComingUp role={user.role} />
      <QuickLinks role={user.role} />
    </>
  )
}

/** The next few dates on the school calendar, within six weeks. */
async function ComingUp({ role }: { role: CurrentUser["role"] }) {
  const today = schoolDay(lagosToday())!
  const entries = (await calendarEntries(role, today, new Date(today.getTime() + 42 * 86_400_000))).slice(0, 5)
  if (entries.length === 0) return null
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Coming up</CardTitle>
        <Button asChild variant="link" size="sm">
          <Link href="/calendar">Full calendar</Link>
        </Button>
      </CardHeader>
      <ul className="divide-y border-t">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
            <span className="w-24 shrink-0 font-semibold text-maroon">{day.format(e.startsOn)}</span>
            <span className="min-w-0 flex-1 truncate">{e.title}</span>
            <Badge variant="muted" className="hidden sm:inline-flex">
              {CATEGORY_LABELS[e.category]}
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Good morning / afternoon / evening, by the clock in Lagos. */
function greeting() {
  const hour = (new Date().getUTCHours() + 1) % 24
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
}

async function Announcements({ user }: { user: CurrentUser }) {
  const audience = user.role === "PARENT" ? "PARENTS" : user.role === "STUDENT" ? "STUDENTS" : "STAFF"
  const pinned = await prisma.announcement.findMany({
    where: { isPinned: true, audience: { in: ["EVERYONE", audience] } },
    orderBy: { createdAt: "desc" },
    take: 2,
  })
  if (pinned.length === 0) return null
  return (
    <div className="space-y-2">
      {pinned.map((a) => (
        <div key={a.id} className="rounded-lg border-l-4 border-gold bg-gold-50 px-4 py-3">
          <p className="font-heading font-bold text-navy">{a.title}</p>
          <p className="mt-0.5 text-sm text-navy/80">{a.body}</p>
        </div>
      ))}
    </div>
  )
}

async function StaffDashboard({ user, aside }: { user: CurrentUser; aside: React.ReactNode }) {
  const term = await getCurrentTerm()
  const today = startOfLagosDay()
  const showMoney = can(user.role, "fees.view")

  const [students, boarders, billed, todayPayments, recent, ordersToPack, butteryToday, myClasses] = await Promise.all([
    prisma.student.count({ where: { status: "ACTIVE" } }),
    prisma.student.count({ where: { status: "ACTIVE", isBoarder: true } }),
    term
      ? prisma.invoice.aggregate({ where: { termId: term.id, status: { not: "CANCELLED" } }, _sum: { totalKobo: true, paidKobo: true } })
      : null,
    showMoney
      ? prisma.payment.aggregate({ where: { status: "SUCCESS", paidAt: { gte: today } }, _sum: { amountKobo: true }, _count: true })
      : null,
    showMoney
      ? prisma.payment.findMany({
          where: { status: "SUCCESS" },
          orderBy: { paidAt: "desc" },
          take: 8,
          include: {
            invoice: { include: { student: true } },
            order: { include: { student: true } },
            wallet: { include: { student: true } },
          },
        })
      : [],
    can(user.role, "store.view") ? prisma.storeOrder.count({ where: { status: "PAID" } }) : 0,
    can(user.role, "buttery.sell") || can(user.role, "buttery.manage")
      ? prisma.walletTransaction.aggregate({
          where: { type: "PURCHASE", createdAt: { gte: today } },
          _sum: { amountKobo: true },
          _count: true,
        })
      : null,
    user.staffId
      ? prisma.classSubject.findMany({
          where: { teacherId: user.staffId },
          include: { classArm: true, subject: true },
          orderBy: { classArm: { name: "asc" } },
        })
      : [],
  ])

  // Store, buttery and boarding staff have no lesson or money panels, so their side cards spread across the page.
  const hasMain = showMoney || myClasses.length > 0 || user.role === "TEACHER"
  const billedKobo = billed?._sum.totalKobo ?? 0
  const paidKobo = billed?._sum.paidKobo ?? 0
  const rate = billedKobo ? Math.round((paidKobo / billedKobo) * 100) : 0

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          label="Active students"
          value={students.toLocaleString()}
          hint={`${boarders} boarders`}
          icon={<GraduationCap className="h-5 w-5" />}
        />
        {showMoney ? (
          <>
            <Stat
              label="Collected this term"
              value={naira(paidKobo)}
              hint={`${rate}% of ${naira(billedKobo)} billed`}
              tone="green"
              icon={<Receipt className="h-5 w-5" />}
            />
            <Stat
              label="Outstanding"
              value={naira(billedKobo - paidKobo)}
              hint={term ? TERM_LABELS[term.name] : "No current term"}
              tone="maroon"
              icon={<AlertTriangle className="h-5 w-5" />}
            />
            <Stat
              label="Received today"
              value={naira(todayPayments?._sum.amountKobo ?? 0)}
              hint={`${todayPayments?._count ?? 0} payments`}
              tone="gold"
              icon={<CreditCard className="h-5 w-5" />}
            />
          </>
        ) : null}
        {ordersToPack ? (
          <Stat label="Store orders to pack" value={ordersToPack} tone="gold" icon={<ShoppingCart className="h-5 w-5" />} />
        ) : null}
        {butteryToday ? (
          <Stat
            label="Buttery sales today"
            value={naira(-(butteryToday._sum.amountKobo ?? 0))}
            hint={`${butteryToday._count} sales`}
            tone="maroon"
            icon={<Wallet className="h-5 w-5" />}
          />
        ) : null}
        {user.role === "HOUSE_MASTER" ? (
          <Stat label="Boarders" value={boarders} tone="maroon" icon={<BedDouble className="h-5 w-5" />} />
        ) : null}
      </div>

      {/* The day's work on the left; news, dates and shortcuts on the right (below it on phones). */}
      <div className={hasMain ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]" : "space-y-6"}>
        <div className={hasMain ? "min-w-0 space-y-6" : "contents"}>
          <TodaysRegister staffId={user.staffId} />
          <TodaysLessons staffId={user.staffId} />

          {myClasses.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>My classes and subjects</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {myClasses.map((c) => (
                  <Button key={c.id} asChild variant="outline" size="sm">
                    <Link href={`/results/scores?class=${c.classArmId}&subject=${c.subjectId}`}>
                      {c.classArm.name} · {c.subject.name}
                    </Link>
                  </Button>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {showMoney ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Latest payments</CardTitle>
                <Button asChild variant="link" size="sm">
                  <Link href="/fees/payments">All payments</Link>
                </Button>
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>When</TH>
                    <TH>Student</TH>
                    <TH>For</TH>
                    <TH>Channel</TH>
                    <TH className="text-right">Amount</TH>
                  </TR>
                </THead>
                <TBody>
                  {recent.length === 0 ? <EmptyRow colSpan={5}>No payments yet.</EmptyRow> : null}
                  {recent.map((p) => {
                    const student = p.invoice?.student ?? p.order?.student ?? p.wallet?.student
                    return (
                      <TR key={p.id}>
                        <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(p.paidAt)}</TD>
                        <TD>{student ? fullName(student) : (p.payerName ?? "—")}</TD>
                        <TD>{{ INVOICE: "School fees", STORE_ORDER: "Store order", WALLET_TOPUP: "Buttery top-up" }[p.purpose]}</TD>
                        <TD>
                          <Badge variant="muted">{p.channel.replace("_", " ")}</Badge>
                        </TD>
                        <TD className="text-right font-semibold">{naira(p.amountKobo)}</TD>
                      </TR>
                    )
                  })}
                </TBody>
              </Table>
            </Card>
          ) : null}
        </div>
        <div className={hasMain ? "space-y-6" : "grid gap-6 lg:grid-cols-2 [&>*]:h-fit"}>
          {aside}
          <QuickLinks role={user.role} />
        </div>
      </div>
    </>
  )
}

/** For a form teacher: has today's register been taken for each of their classes? */
async function TodaysRegister({ staffId }: { staffId: string | null }) {
  if (!staffId) return null
  const arms = await prisma.classArm.findMany({ where: { formTeacherId: staffId }, orderBy: { name: "asc" } })
  if (arms.length === 0) return null
  const today = schoolDay(lagosToday())!
  const marked = await prisma.attendance.groupBy({
    by: ["studentId"],
    where: { date: today, student: { classArmId: { in: arms.map((a) => a.id) } } },
  })
  const students = await prisma.student.findMany({
    where: { classArmId: { in: arms.map((a) => a.id) }, status: "ACTIVE" },
    select: { id: true, classArmId: true },
  })
  const markedIds = new Set(marked.map((m) => m.studentId))
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today&apos;s register</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {arms.map((arm) => {
          const mine = students.filter((s) => s.classArmId === arm.id)
          const done = mine.length > 0 && mine.every((s) => markedIds.has(s.id))
          return (
            <Button key={arm.id} asChild size="sm" variant={done ? "outline" : "default"}>
              <Link href={`/attendance?class=${arm.id}`}>
                {arm.name} · {done ? "taken ✓" : "take register"}
              </Link>
            </Button>
          )
        })}
      </CardContent>
    </Card>
  )
}

/** A teacher's lessons today, with the one on now (or next) picked out. */
async function TodaysLessons({ staffId }: { staffId: string | null }) {
  const day = lagosWeekday()
  if (!staffId || !day) return null
  const [slots, periods] = await Promise.all([teacherSlots(staffId), listPeriods()])
  const today = slots.filter((s) => s.day === day)
  if (today.length === 0) return null
  const now = lagosClock()
  const lessons = periods
    .map((p) => ({ period: p, slot: today.find((s) => s.periodId === p.id) }))
    .filter((l): l is { period: (typeof periods)[number]; slot: (typeof today)[number] } => Boolean(l.slot))
  const current = lessons.find((l) => l.period.endsAt > now)
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Today&apos;s lessons</CardTitle>
        <Button asChild variant="link" size="sm">
          <Link href="/timetable">My week</Link>
        </Button>
      </CardHeader>
      <ul className="divide-y border-t">
        {lessons.map(({ period, slot }) => {
          const isNow = slot === current?.slot
          const past = period.endsAt <= now
          return (
            <li
              key={slot.id}
              className={`flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5 ${isNow ? "bg-gold-50" : ""} ${past ? "text-muted-foreground" : ""}`}
            >
              <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                {period.startsAt}–{period.endsAt}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">
                {slot.classSubject.subject.name} · {slot.classArm.name}
              </span>
              {isNow ? <Badge variant="gold">{period.startsAt <= now ? "Now" : "Next"}</Badge> : null}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function QuickLinks({ role }: { role: CurrentUser["role"] }) {
  const links = [
    { href: "/fees/invoices", label: "Record a payment", show: can(role, "payments.record") },
    { href: "/fees", label: "Set term fees", show: can(role, "fees.manage") },
    { href: "/students/new", label: "Add a student", show: can(role, "students.manage") },
    { href: "/students/import", label: "Import students", show: can(role, "students.import") },
    { href: "/admissions", label: "Review applications", show: can(role, "admissions.manage") },
    { href: "/attendance", label: "Take attendance", show: can(role, "attendance.mark") },
    { href: "/homework", label: "Set homework", show: can(role, "homework.set") },
    {
      href: "/lesson-notes",
      label: can(role, "lessons.review") ? "Review lesson notes" : "Write lesson notes",
      show: can(role, "lessons.write"),
    },
    { href: "/conduct", label: "Record a merit or incident", show: can(role, "conduct.record") },
    { href: "/results/scores", label: "Enter scores", show: can(role, "scores.enter") },
    { href: "/results/reports", label: "Compile report cards", show: can(role, "results.compile") },
    { href: "/hostel/clearance", label: "Resumption check", show: can(role, "hostel.manage") },
    { href: "/sick-bay", label: "Record a sick bay visit", show: can(role, "health.record") },
    { href: "/exeats", label: "Exeats", show: can(role, "exeat.gate") },
    { href: "/leave", label: "Staff leave", show: can(role, "leave.approve") },
    {
      href: "/expenses",
      label: can(role, "expenses.approve") ? "Approve spending" : "Ask for spending",
      show: can(role, "expenses.request"),
    },
    { href: "/announcements", label: "Post an announcement", show: can(role, "announcements.manage") },
    { href: "/messages", label: "Message families", show: can(role, "messages.send") },
    { href: "/library", label: "Lend a book", show: can(role, "library.manage") },
    { href: "/visitors", label: "Sign a visitor in", show: can(role, "visitors.manage") },
    { href: "/store/orders", label: "Store orders", show: can(role, "store.manage") },
    { href: "/buttery", label: "Open the buttery till", show: can(role, "buttery.sell") },
    { href: "/buttery/cards", label: "Issue a buttery card", show: can(role, "buttery.manage") },
  ].filter((l) => l.show)
  if (links.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick actions</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {links.map((l) => (
          <Button key={l.href} asChild variant="secondary" size="sm">
            <Link href={l.href}>{l.label}</Link>
          </Button>
        ))}
      </CardContent>
    </Card>
  )
}

async function FamilyDashboard({ user }: { user: CurrentUser }) {
  const ids = (await familyStudentIds(user)) ?? []
  const term = await getCurrentTerm()
  if (ids.length === 0) {
    return (
      <EmptyState title="No student linked yet">
        Your login is not yet linked to a student. Please contact the bursary with your child&apos;s admission number.
      </EmptyState>
    )
  }
  const children = await prisma.student.findMany({
    where: { id: { in: ids } },
    include: {
      classArm: true,
      house: true,
      wallet: true,
      invoices: term ? { where: { termId: term.id } } : false,
      reports: {
        where: { status: "PUBLISHED" },
        include: { term: { include: { session: true } } },
        orderBy: { publishedAt: "desc" },
        take: 1,
      },
    },
  })
  const attendance = term
    ? await prisma.attendance.groupBy({ by: ["studentId", "status"], where: { termId: term.id, studentId: { in: ids } }, _count: true })
    : []
  const photos = await photoVersions("STUDENT", ids)
  const today = schoolDay(lagosToday())!
  const homework = await prisma.homework.findMany({
    where: {
      dueOn: { gte: today },
      classSubject: { classArmId: { in: children.map((c) => c.classArmId).filter((id): id is string => Boolean(id)) } },
    },
    select: { classSubject: { select: { classArmId: true } }, done: { where: { studentId: { in: ids } }, select: { studentId: true } } },
  })
  const homeworkToDo = (child: { id: string; classArmId: string | null }) =>
    homework.filter((h) => h.classSubject.classArmId === child.classArmId && !h.done.some((d) => d.studentId === child.id)).length
  const daysIn = (id: string, statuses: string[]) =>
    attendance.filter((a) => a.studentId === id && statuses.includes(a.status)).reduce((n, a) => n + a._count, 0)
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {children.map((child) => {
        const invoice = child.invoices?.[0]
        const report = child.reports[0]
        const owed = invoice ? invoice.totalKobo - invoice.paidKobo : 0
        return (
          <Card key={child.id} className="overflow-hidden">
            <div className="flex items-center gap-3 border-b bg-navy px-4 py-4 text-white sm:gap-4 sm:px-5">
              {photos.has(child.id) ? (
                <Avatar src={photoUrl("STUDENT", child.id, photos.get(child.id)!)} initials="" className="h-14 w-12 border-white/30" />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 font-heading text-lg font-bold">
                  {child.firstName[0]}
                  {child.lastName[0]}
                </span>
              )}
              <div>
                <p className="font-heading text-lg font-bold">{fullName(child)}</p>
                <p className="text-xs text-white/75">
                  {child.admissionNo} · {child.classArm?.name ?? "No class"} · {child.isBoarder ? "Boarder" : "Day student"}
                </p>
              </div>
              {child.house ? (
                <span
                  className="ml-auto rounded-full px-2.5 py-1 text-xs font-semibold"
                  style={{ backgroundColor: child.house.colour, color: readableOn(child.house.colour) }}
                >
                  {child.house.name}
                </span>
              ) : null}
            </div>
            <CardContent className="grid grid-cols-2 gap-4 pt-5 lg:grid-cols-4">
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">This term&apos;s fees</p>
                {invoice ? (
                  <>
                    <p className="mt-1 font-heading text-xl font-bold text-navy">{owed > 0 ? naira(owed) : "Paid"}</p>
                    {isOverdue(invoice) ? <Badge variant="danger">Overdue</Badge> : <StatusBadge status={invoice.status} />}
                    {owed > 0 && invoice.dueDate && !isOverdue(invoice) ? (
                      <p className="text-xs text-muted-foreground">Due {formatDate(invoice.dueDate)}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Not billed yet</p>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">Latest result</p>
                {report ? (
                  <>
                    <p className="mt-1 font-heading text-xl font-bold text-navy">{report.average.toFixed(1)}%</p>
                    <p className="text-xs text-muted-foreground">
                      {report.position ? `${ordinal(report.position)} of ${report.classSize}` : ""} · {TERM_LABELS[report.term.name]}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">None published</p>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">Attendance</p>
                {daysIn(child.id, ["PRESENT", "LATE", "ABSENT", "EXCUSED"]) ? (
                  <>
                    <p className="mt-1 font-heading text-xl font-bold text-navy">
                      {daysIn(child.id, ["PRESENT", "LATE"])}
                      <span className="text-sm font-normal text-muted-foreground">
                        {" "}
                        / {daysIn(child.id, ["PRESENT", "LATE", "ABSENT", "EXCUSED"])} days
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">{daysIn(child.id, ["ABSENT"])} absent this term</p>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Not recorded yet</p>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">Buttery card</p>
                {child.wallet ? (
                  <>
                    <p className="mt-1 font-heading text-xl font-bold text-navy">{naira(child.wallet.balanceKobo)}</p>
                    {child.wallet.isFrozen ? <Badge variant="danger">Frozen</Badge> : <Badge variant="success">Active</Badge>}
                  </>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">No card</p>
                )}
              </div>
            </CardContent>
            <div className="flex flex-wrap gap-2 border-t px-4 py-3 sm:px-5 [&>*]:max-sm:flex-1">
              {owed > 0 ? (
                <Button asChild size="sm">
                  <Link href="/my/fees">Pay {naira(owed)}</Link>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href="/my/results">Results</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/my/timetable">Timetable</Link>
              </Button>
              <Button asChild size="sm" variant={homeworkToDo(child) ? "secondary" : "outline"}>
                <Link href="/my/homework">Homework{homeworkToDo(child) ? ` · ${homeworkToDo(child)} to do` : ""}</Link>
              </Button>
              {child.isBoarder ? (
                <Button asChild size="sm" variant="outline">
                  <Link href="/my/hostel">Hostel list</Link>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href="/my/wallet">Buttery card</Link>
              </Button>
            </div>
          </Card>
        )
      })}
      {user.role === "PARENT" ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground lg:col-span-2">
          <Users className="h-4 w-4" /> Not seeing all your children? Ask the bursary to link them to your login.
        </p>
      ) : null}
    </div>
  )
}
