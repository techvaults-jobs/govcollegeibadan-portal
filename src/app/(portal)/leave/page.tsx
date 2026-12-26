import type { Metadata } from "next"
import { redirect } from "next/navigation"
import type { LeaveStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/session"
import { can, isStaffRole } from "@/lib/roles"
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"
import { LEAVE_LABELS } from "@/lib/options"
import { lagosWeekday } from "@/lib/timetable"
import { requestLeave, decideLeave, cancelLeave } from "@/app/actions/leave"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { ActionDialog } from "@/components/forms/action-dialog"
import { XCircle, Plus } from "lucide-react"

export const metadata: Metadata = { title: "Leave" }

const TONE: Record<LeaveStatus, "warning" | "success" | "danger" | "muted"> = {
  PENDING: "warning",
  APPROVED: "success",
  DECLINED: "danger",
  CANCELLED: "muted",
}
const STATUS: Record<LeaveStatus, string> = { PENDING: "Waiting", APPROVED: "Approved", DECLINED: "Declined", CANCELLED: "Cancelled" }
const DAY_MS = 86_400_000

export default async function LeavePage() {
  const user = await requireUser()
  if (!isStaffRole(user.role)) redirect("/dashboard?denied=1")
  const approver = can(user.role, "leave.approve")
  const today = schoolDay(lagosToday())!
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1))
  const staffName = { staff: { include: { user: { select: { name: true } } } } } as const

  const [mine, pending, awayToday, upcoming] = await Promise.all([
    user.staffId ? prisma.leaveRequest.findMany({ where: { staffId: user.staffId }, orderBy: { startsOn: "desc" }, take: 20 }) : [],
    approver ? prisma.leaveRequest.findMany({ where: { status: "PENDING" }, include: staffName, orderBy: { startsOn: "asc" } }) : [],
    approver
      ? prisma.leaveRequest.findMany({
          where: { status: "APPROVED", startsOn: { lte: today }, endsOn: { gte: today } },
          include: staffName,
        })
      : [],
    approver
      ? prisma.leaveRequest.findMany({
          where: { status: "APPROVED", startsOn: { gt: today, lte: new Date(today.getTime() + 30 * DAY_MS) } },
          include: staffName,
          orderBy: { startsOn: "asc" },
        })
      : [],
  ])
  // Lessons today for each teacher who is away, so cover can be arranged.
  const weekday = lagosWeekday()
  const lessons =
    approver && weekday && awayToday.length
      ? await prisma.timetableSlot.findMany({
          where: { day: weekday, classSubject: { teacherId: { in: awayToday.map((l) => l.staffId) } } },
          select: { classSubject: { select: { teacherId: true } } },
        })
      : []
  const coverFor = (staffId: string) => lessons.filter((l) => l.classSubject.teacherId === staffId).length
  const taken = mine.filter((l) => l.status === "APPROVED" && l.startsOn >= yearStart)
  const takenBy = Object.entries(LEAVE_LABELS)
    .map(([type, label]) => ({ label, days: taken.filter((l) => l.type === type).reduce((n, l) => n + l.days, 0) }))
    .filter((t) => t.days > 0)

  const range = (l: { startsOn: Date; endsOn: Date; days: number }) => (
    <span className="text-sm">
      {formatDate(l.startsOn)}
      {l.endsOn > l.startsOn ? ` – ${formatDate(l.endsOn)}` : ""}
      <span className="block text-xs text-muted-foreground">
        {l.days} working day{l.days === 1 ? "" : "s"}
      </span>
    </span>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave"
        description={
          approver
            ? "Decide staff leave requests and see who is away, with the lessons that need cover."
            : "Ask for leave and follow your requests."
        }
        actions={
          <JumpButton target="request-leave">
            <Plus /> Request leave
          </JumpButton>
        }
      />
      {approver ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat label="Waiting for a decision" value={pending.length} tone="gold" />
            <Stat label="Away today" value={awayToday.length} tone="maroon" />
            <Stat
              label="Lessons to cover today"
              value={awayToday.reduce((n, l) => n + coverFor(l.staffId), 0)}
              hint={weekday ? undefined : "No lessons at the weekend"}
            />
            <Stat label="Leave starting in 30 days" value={upcoming.length} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Waiting for a decision</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Staff</TH>
                  <TH>Leave</TH>
                  <TH>When</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {pending.length === 0 ? <EmptyRow colSpan={4}>No requests waiting.</EmptyRow> : null}
                {pending.map((l) => (
                  <TR key={l.id}>
                    <TD className="font-medium">{l.staff.user.name}</TD>
                    <TD className="text-sm">
                      {LEAVE_LABELS[l.type]}
                      <span className="block text-xs text-muted-foreground">{l.reason}</span>
                      {l.coverNote ? <span className="block text-xs text-muted-foreground">Cover: {l.coverNote}</span> : null}
                    </TD>
                    <TD>{range(l)}</TD>
                    <TD>
                      {l.staffId === user.staffId ? (
                        <span className="text-xs text-muted-foreground">Another approver decides your own leave</span>
                      ) : (
                        <div className="flex flex-col gap-2 sm:items-end">
                          <ActionForm action={decideLeave}>
                            <input type="hidden" name="leaveId" value={l.id} />
                            <input type="hidden" name="decision" value="approve" />
                            <SubmitButton size="sm">Approve</SubmitButton>
                          </ActionForm>
                          <ActionDialog
                            action={decideLeave}
                            trigger="Decline"
                            tone="danger"
                            icon={<XCircle />}
                            title={`Decline ${l.staff.user.name}'s leave?`}
                            description={`${LEAVE_LABELS[l.type]}, ${formatDate(l.startsOn)} to ${formatDate(l.endsOn)} (${l.days} working day${l.days === 1 ? "" : "s"}). They will see your reason.`}
                            submitLabel="Decline leave"
                          >
                            <input type="hidden" name="leaveId" value={l.id} />
                            <input type="hidden" name="decision" value="decline" />
                            <Field label="Reason" htmlFor={`decline-${l.id}`}>
                              <Textarea
                                id={`decline-${l.id}`}
                                name="note"
                                rows={3}
                                maxLength={200}
                                required
                                placeholder="e.g. Exams that week; can it move to the following Monday?"
                              />
                            </Field>
                          </ActionDialog>
                        </div>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Away today</CardTitle>
              </CardHeader>
              <ul className="divide-y border-t">
                {awayToday.length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted-foreground">Everyone is in today.</li>
                ) : null}
                {awayToday.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{l.staff.user.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {LEAVE_LABELS[l.type]} until {formatDate(l.endsOn)}
                      </span>
                    </span>
                    {coverFor(l.staffId) ? <Badge variant="warning">{coverFor(l.staffId)} lessons to cover</Badge> : null}
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Coming up</CardTitle>
                <CardDescription>Approved leave starting in the next 30 days.</CardDescription>
              </CardHeader>
              <ul className="divide-y border-t">
                {upcoming.length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted-foreground">No leave coming up.</li>
                ) : null}
                {upcoming.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                    <span className="font-medium">{l.staff.user.name}</span>
                    <span className="text-right text-xs text-muted-foreground">
                      {LEAVE_LABELS[l.type]} · {formatDate(l.startsOn)} – {formatDate(l.endsOn)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      ) : null}

      {user.staffId ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <Card>
            <CardHeader>
              <CardTitle>My leave</CardTitle>
              <CardDescription>
                {takenBy.length
                  ? `Taken this year: ${takenBy.map((t) => `${t.days} day${t.days === 1 ? "" : "s"} ${t.label.toLowerCase()}`).join(", ")}.`
                  : "No leave taken this year."}
              </CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Leave</TH>
                  <TH>When</TH>
                  <TH>Status</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {mine.length === 0 ? <EmptyRow colSpan={4}>No requests yet.</EmptyRow> : null}
                {mine.map((l) => (
                  <TR key={l.id}>
                    <TD className="text-sm">
                      {LEAVE_LABELS[l.type]}
                      <span className="block text-xs text-muted-foreground">{l.reason}</span>
                    </TD>
                    <TD>{range(l)}</TD>
                    <TD>
                      <Badge variant={TONE[l.status]}>{STATUS[l.status]}</Badge>
                      {l.decisionNote ? <span className="block text-xs text-muted-foreground">{l.decisionNote}</span> : null}
                    </TD>
                    <TD className="text-right">
                      {(l.status === "PENDING" || l.status === "APPROVED") && l.endsOn >= today ? (
                        <ActionForm action={cancelLeave} confirm="Cancel this leave?">
                          <input type="hidden" name="leaveId" value={l.id} />
                          <SubmitButton size="sm" variant="ghost">
                            Cancel
                          </SubmitButton>
                        </ActionForm>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card id="request-leave" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Request leave</CardTitle>
              <CardDescription>The principal is told at once. Weekends are not counted.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={requestLeave} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Type of leave" htmlFor="type">
                  <Select id="type" name="type" defaultValue="ANNUAL">
                    {Object.entries(LEAVE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="First day" htmlFor="startsOn">
                    <Input id="startsOn" name="startsOn" type="date" required />
                  </Field>
                  <Field label="Last day" htmlFor="endsOn">
                    <Input id="endsOn" name="endsOn" type="date" required />
                  </Field>
                </div>
                <Field label="Reason" htmlFor="reason">
                  <Textarea id="reason" name="reason" rows={2} maxLength={300} required />
                </Field>
                <Field label="Cover arranged (optional)" htmlFor="coverNote" hint="Who will take your classes or duties.">
                  <Input id="coverNote" name="coverNote" maxLength={300} placeholder="Mrs Ekpo will take JSS 2 Maths" />
                </Field>
                <SubmitButton>Send request</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
