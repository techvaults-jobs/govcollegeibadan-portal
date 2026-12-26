import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDateTime, fullName, now, startOfLagosDay } from "@/lib/utils"
import { EXEAT_LABELS, EXEAT_TONE } from "@/lib/options"
import { requestExeat, decideExeat, checkOutExeat, checkInExeat, cancelExeat } from "@/app/actions/exeats"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentPicker } from "@/components/forms/remote-picker"
import { ExeatFields } from "@/components/forms/exeat-fields"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { ActionDialog } from "@/components/forms/action-dialog"
import { Textarea } from "@/components/ui/input"
import { XCircle, Plus } from "lucide-react"

export const metadata: Metadata = { title: "Exeats" }

const include = { student: { include: { classArm: true, house: true } } } as const

export default async function ExeatsPage() {
  const user = await requireCapability("exeat.gate")
  // The gate checks students out and in; approving, declining and raising exeats is the house master's.
  const approve = can(user.role, "exeat.manage")
  const today = startOfLagosDay()
  const tomorrow = new Date(today.getTime() + 86_400_000)
  const at = now()
  const [waiting, out, approved, recent] = await Promise.all([
    prisma.exeat.findMany({ where: { status: "REQUESTED" }, include, orderBy: { leaveAt: "asc" } }),
    prisma.exeat.findMany({ where: { status: "OUT" }, include, orderBy: { returnBy: "asc" } }),
    prisma.exeat.findMany({ where: { status: "APPROVED" }, include, orderBy: { leaveAt: "asc" } }),
    prisma.exeat.findMany({
      where: { status: { in: ["RETURNED", "DECLINED", "CANCELLED"] } },
      include,
      orderBy: { updatedAt: "desc" },
      take: 25,
    }),
  ])
  const overdue = out.filter((e) => e.returnBy < at)
  const leavingToday = approved.filter((e) => e.leaveAt < tomorrow)

  const who = (e: (typeof waiting)[number]) => (
    <>
      <Link href={`/students/${e.studentId}`} className="font-medium text-secondary hover:underline">
        {fullName(e.student)}
      </Link>
      <span className="block text-xs text-muted-foreground">
        {e.student.classArm?.name} · {e.student.house?.name ?? "No house"} · {e.number}
      </span>
    </>
  )
  const when = (e: (typeof waiting)[number]) => (
    <span className="text-sm">
      {formatDateTime(e.leaveAt)}
      <span className="block text-xs text-muted-foreground">back by {formatDateTime(e.returnBy)}</span>
    </span>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exeats"
        description="Boarders' permission to leave school: approve requests, check students out at the gate and back in on return."
        actions={
          <JumpButton target="raise-exeat">
            <Plus /> Raise an exeat
          </JumpButton>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Waiting for approval" value={waiting.length} tone="gold" />
        <Stat label="Leaving today" value={leavingToday.length} />
        <Stat label="Out of school now" value={out.length} tone="green" />
        <Stat label="Late back" value={overdue.length} tone="maroon" />
      </div>

      <div className={approve ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]" : "space-y-6"}>
        <div className="min-w-0 space-y-6">
          {approve ? (
            <Card>
              <CardHeader>
                <CardTitle>Waiting for approval</CardTitle>
                <CardDescription>The family is told the decision at once. Give a reason when declining.</CardDescription>
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>Student</TH>
                    <TH>When</TH>
                    <TH>Reason and collector</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {waiting.length === 0 ? <EmptyRow colSpan={4}>No requests waiting.</EmptyRow> : null}
                  {waiting.map((e) => (
                    <TR key={e.id}>
                      <TD>{who(e)}</TD>
                      <TD>{when(e)}</TD>
                      <TD className="text-sm">
                        {e.reason}
                        <span className="block text-xs text-muted-foreground">
                          Collected by {e.collectorName}
                          {e.collectorPhone ? ` · ${e.collectorPhone}` : ""}
                        </span>
                      </TD>
                      <TD>
                        <div className="flex flex-col gap-2 sm:items-end">
                          <ActionForm action={decideExeat}>
                            <input type="hidden" name="exeatId" value={e.id} />
                            <input type="hidden" name="decision" value="approve" />
                            <SubmitButton size="sm">Approve</SubmitButton>
                          </ActionForm>
                          <ActionDialog
                            action={decideExeat}
                            trigger="Decline"
                            tone="danger"
                            icon={<XCircle />}
                            title={`Decline exeat for ${e.student.firstName}?`}
                            description={`${fullName(e.student)} · ${formatDateTime(e.leaveAt)} to ${formatDateTime(e.returnBy)}. The family sees your reason.`}
                            submitLabel="Decline exeat"
                          >
                            <input type="hidden" name="exeatId" value={e.id} />
                            <input type="hidden" name="decision" value="decline" />
                            <Field label="Reason for the family" htmlFor={`decline-${e.id}`}>
                              <Textarea
                                id={`decline-${e.id}`}
                                name="note"
                                rows={3}
                                maxLength={200}
                                required
                                placeholder="e.g. Mid-term tests that week; please request after Friday."
                              />
                            </Field>
                          </ActionDialog>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Out of school now</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Left</TH>
                  <TH>Due back</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {out.length === 0 ? <EmptyRow colSpan={4}>Every boarder is in school.</EmptyRow> : null}
                {out.map((e) => (
                  <TR key={e.id}>
                    <TD>{who(e)}</TD>
                    <TD className="text-sm text-muted-foreground">{formatDateTime(e.checkedOutAt)}</TD>
                    <TD className="text-sm">
                      {formatDateTime(e.returnBy)}
                      {e.returnBy < at ? (
                        <Badge variant="danger" className="ml-2">
                          Late
                        </Badge>
                      ) : null}
                    </TD>
                    <TD className="text-right">
                      <ActionForm action={checkInExeat}>
                        <input type="hidden" name="exeatId" value={e.id} />
                        <SubmitButton size="sm" variant="secondary">
                          Check in
                        </SubmitButton>
                      </ActionForm>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Approved, not yet left</CardTitle>
              <CardDescription>
                Check the collector&apos;s identity against the name on the exeat before checking the student out.
              </CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>When</TH>
                  <TH>Collector</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {approved.length === 0 ? <EmptyRow colSpan={4}>No approved exeats waiting.</EmptyRow> : null}
                {approved.map((e) => (
                  <TR key={e.id}>
                    <TD>{who(e)}</TD>
                    <TD>{when(e)}</TD>
                    <TD className="text-sm">
                      {e.collectorName}
                      {e.collectorPhone ? <span className="block text-xs text-muted-foreground">{e.collectorPhone}</span> : null}
                    </TD>
                    <TD>
                      <div className="flex justify-end gap-2">
                        {approve ? (
                          <ActionForm action={cancelExeat} confirm={`Cancel exeat ${e.number}?`}>
                            <input type="hidden" name="exeatId" value={e.id} />
                            <SubmitButton size="sm" variant="ghost">
                              Cancel
                            </SubmitButton>
                          </ActionForm>
                        ) : null}
                        <ActionForm action={checkOutExeat}>
                          <input type="hidden" name="exeatId" value={e.id} />
                          <SubmitButton size="sm">Check out</SubmitButton>
                        </ActionForm>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>When</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {recent.length === 0 ? <EmptyRow colSpan={3}>No exeats yet.</EmptyRow> : null}
                {recent.map((e) => (
                  <TR key={e.id}>
                    <TD>{who(e)}</TD>
                    <TD>{when(e)}</TD>
                    <TD>
                      <Badge variant={EXEAT_TONE[e.status]}>{EXEAT_LABELS[e.status]}</Badge>
                      {e.decisionNote ? <span className="block text-xs text-muted-foreground">{e.decisionNote}</span> : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>

        {approve ? (
          <Card id="raise-exeat" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Raise an exeat</CardTitle>
              <CardDescription>For a request made in person or by phone. It is approved at once and the family is told.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={requestExeat} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Boarder" htmlFor="student">
                  <StudentPicker />
                </Field>
                <ExeatFields />
                <SubmitButton>Approve exeat</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
