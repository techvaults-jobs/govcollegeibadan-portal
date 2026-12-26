import type { Metadata } from "next"
import Link from "next/link"
import type { SickBayOutcome } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDateTime, fullName, startOfLagosDay } from "@/lib/utils"
import { OUTCOME_LABELS } from "@/lib/options"
import { recordVisit, dischargeVisit } from "@/app/actions/sick-bay"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentPicker } from "@/components/forms/remote-picker"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Sick Bay" }

const OUTCOME_TONE: Record<SickBayOutcome, "success" | "warning" | "danger" | "muted"> = {
  RETURNED_TO_CLASS: "success",
  RESTING_IN_SICK_BAY: "warning",
  REFERRED_TO_HOSPITAL: "danger",
  SENT_HOME: "muted",
}

export default async function SickBayPage() {
  const user = await requireCapability("health.view")
  const record = can(user.role, "health.record")
  const today = startOfLagosDay()
  const fortnight = new Date(today.getTime() - 13 * 86_400_000)
  const [open, recent, todayCount] = await Promise.all([
    prisma.sickBayVisit.findMany({
      where: { dischargedAt: null },
      include: { student: { include: { classArm: true, house: true } } },
      orderBy: { seenAt: "asc" },
    }),
    prisma.sickBayVisit.findMany({
      where: { seenAt: { gte: fortnight } },
      include: { student: { include: { classArm: true } } },
      orderBy: { seenAt: "desc" },
      take: 60,
    }),
    prisma.sickBayVisit.count({ where: { seenAt: { gte: today } } }),
  ])
  const resting = open.filter((v) => v.outcome === "RESTING_IN_SICK_BAY")
  const hospital = open.filter((v) => v.outcome === "REFERRED_TO_HOSPITAL")
  const complaints = new Map<string, number>()
  for (const v of recent) {
    const key = v.complaint.toLowerCase().split(/[,.;]/)[0].trim()
    complaints.set(key, (complaints.get(key) ?? 0) + 1)
  }
  const common = [...complaints.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sick Bay"
        description="Every visit is recorded here and the family is told straight away, and again when the student is discharged."
        actions={
          <JumpButton target="record-visit">
            <Plus /> Record a visit
          </JumpButton>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Visits today" value={todayCount} />
        <Stat label="Resting in the sick bay" value={resting.length} tone="gold" />
        <Stat label="At hospital" value={hospital.length} tone="maroon" />
        <Stat label="Visits in 14 days" value={recent.length} hint={common[0] ? `Most often: ${common[0][0]}` : undefined} tone="green" />
      </div>

      <div className={`grid gap-6 ${record ? "xl:grid-cols-[minmax(0,1fr)_400px]" : ""}`}>
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>In the sick bay or at hospital now</CardTitle>
              <CardDescription>Discharge each student when they return to normal activities.</CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Complaint</TH>
                  <TH>Since</TH>
                  <TH>Status</TH>
                  {record ? <TH /> : null}
                </TR>
              </THead>
              <TBody>
                {open.length === 0 ? <EmptyRow colSpan={record ? 5 : 4}>No one is in the sick bay.</EmptyRow> : null}
                {open.map((v) => (
                  <TR key={v.id}>
                    <TD>
                      <Link href={`/students/${v.studentId}`} className="font-medium text-secondary hover:underline">
                        {fullName(v.student)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {v.student.classArm?.name} · {v.student.house?.name ?? "No house"}
                      </span>
                    </TD>
                    <TD className="text-sm">
                      {v.complaint}
                      {v.temperature ? <span className="block text-xs text-muted-foreground">{v.temperature.toFixed(1)}°C</span> : null}
                    </TD>
                    <TD className="whitespace-nowrap text-sm text-muted-foreground">{formatDateTime(v.seenAt)}</TD>
                    <TD>
                      <Badge variant={OUTCOME_TONE[v.outcome]}>{OUTCOME_LABELS[v.outcome]}</Badge>
                    </TD>
                    {record ? (
                      <TD className="text-right">
                        <ActionForm action={dischargeVisit} confirm={`Discharge ${v.student.firstName}? The family will be told.`}>
                          <input type="hidden" name="visitId" value={v.id} />
                          <SubmitButton size="sm" variant="outline">
                            Discharge
                          </SubmitButton>
                        </ActionForm>
                      </TD>
                    ) : null}
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Visits in the last 14 days</CardTitle>
              {common.length ? <CardDescription>Most common: {common.map(([c, n]) => `${c} (${n})`).join(", ")}</CardDescription> : null}
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Student</TH>
                  <TH>Complaint</TH>
                  <TH>Treatment</TH>
                  <TH>Outcome</TH>
                </TR>
              </THead>
              <TBody>
                {recent.length === 0 ? <EmptyRow colSpan={5}>No visits in the last 14 days.</EmptyRow> : null}
                {recent.map((v) => (
                  <TR key={v.id}>
                    <TD className="whitespace-nowrap text-sm text-muted-foreground">{formatDateTime(v.seenAt)}</TD>
                    <TD>
                      <Link href={`/students/${v.studentId}`} className="font-medium text-secondary hover:underline">
                        {fullName(v.student)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{v.student.classArm?.name}</span>
                    </TD>
                    <TD className="text-sm">{v.complaint}</TD>
                    <TD className="text-sm text-muted-foreground">{v.treatment ?? "—"}</TD>
                    <TD>
                      <Badge variant={OUTCOME_TONE[v.outcome]}>{OUTCOME_LABELS[v.outcome]}</Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>

        {record ? (
          <Card id="record-visit" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Record a visit</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={recordVisit} resetOnSuccess className="flex flex-col gap-3" key="visit">
                <Field label="Student" htmlFor="student">
                  <StudentPicker />
                </Field>
                <Field label="Complaint" htmlFor="complaint">
                  <Input id="complaint" name="complaint" placeholder="Headache, fever" required maxLength={200} />
                </Field>
                <Field label="Temperature (°C)" htmlFor="temperature">
                  <Input id="temperature" name="temperature" inputMode="decimal" placeholder="37.0" />
                </Field>
                <Field label="Treatment given" htmlFor="treatment">
                  <Textarea id="treatment" name="treatment" rows={2} maxLength={300} placeholder="Paracetamol 500mg, rest" />
                </Field>
                <Field label="Outcome" htmlFor="outcome">
                  <Select id="outcome" name="outcome" defaultValue="RETURNED_TO_CLASS">
                    {Object.entries(OUTCOME_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Notes" htmlFor="notes">
                  <Textarea id="notes" name="notes" rows={2} maxLength={500} />
                </Field>
                <SubmitButton>Record visit and tell the family</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
