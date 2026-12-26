import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDate, formatDateTime, fullName, lagosToday, now, schoolDay } from "@/lib/utils"
import { VISIT_PURPOSES } from "@/lib/options"
import { signInVisitor, signOutVisitor } from "@/app/actions/visitors"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentPicker } from "@/components/forms/remote-picker"
import { DatePicker } from "@/components/forms/date-picker"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Visitors' Book" }

/** On site longer than this is worth a look. */
const LONG_STAY_MS = 4 * 3_600_000
const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })

export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireCapability("visitors.manage")
  const { date } = await searchParams
  const today = lagosToday()
  const dayText = schoolDay(date) && date! <= today ? date! : today
  const start = new Date(`${dayText}T00:00:00+01:00`)
  const end = new Date(start.getTime() + 86_400_000)
  const at = now()
  const [onSite, log] = await Promise.all([
    prisma.visitor.findMany({
      where: { signedOutAt: null },
      include: { student: { include: { classArm: true } } },
      orderBy: { signedInAt: "asc" },
    }),
    prisma.visitor.findMany({
      where: { signedInAt: { gte: start, lt: end } },
      include: { student: { include: { classArm: true } } },
      orderBy: { signedInAt: "desc" },
    }),
  ])
  const parents = log.filter((v) => v.purpose === "Parent visit").length
  const longStay = onSite.filter((v) => at.getTime() - v.signedInAt.getTime() > LONG_STAY_MS)
  const linkStudents = can(user.role, "students.view")

  const visiting = (v: (typeof log)[number]) =>
    v.student ? (
      <span className="block text-xs text-muted-foreground">
        Student:{" "}
        {linkStudents ? (
          <Link href={`/students/${v.student.id}`} className="text-secondary hover:underline">
            {fullName(v.student)}
          </Link>
        ) : (
          fullName(v.student)
        )}{" "}
        ({v.student.classArm?.name})
      </span>
    ) : null

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visitors' Book"
        description="Sign every visitor in at the gate and out when they leave, so the school always knows who is on site."
        actions={
          <JumpButton target="sign-in-visitor">
            <Plus /> Sign a visitor in
          </JumpButton>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="On site now" value={onSite.length} tone="gold" />
        <Stat label={dayText === today ? "Visitors today" : `Visitors ${formatDate(start)}`} value={log.length} />
        <Stat label="Parent visits" value={parents} tone="green" />
        <Stat label="On site over 4 hours" value={longStay.length} tone="maroon" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>On site now</CardTitle>
              <CardDescription>Sign each visitor out as they leave and collect their badge.</CardDescription>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Visitor</TH>
                  <TH>Here to see</TH>
                  <TH>Signed in</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {onSite.length === 0 ? <EmptyRow colSpan={4}>No visitors on site.</EmptyRow> : null}
                {onSite.map((v) => (
                  <TR key={v.id}>
                    <TD>
                      <span className="font-medium">{v.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[v.phone, v.badgeNo ? `Badge ${v.badgeNo}` : null, v.vehicle].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </TD>
                    <TD className="text-sm">
                      {v.toSee} <Badge variant="muted">{v.purpose}</Badge>
                      {visiting(v)}
                    </TD>
                    <TD className="whitespace-nowrap text-sm">
                      {time.format(v.signedInAt)}
                      {at.getTime() - v.signedInAt.getTime() > LONG_STAY_MS ? (
                        <Badge variant="warning" className="ml-2">
                          Over 4h
                        </Badge>
                      ) : null}
                    </TD>
                    <TD className="text-right">
                      <ActionForm action={signOutVisitor}>
                        <input type="hidden" name="visitorId" value={v.id} />
                        <SubmitButton size="sm" variant="secondary">
                          Sign out
                        </SubmitButton>
                      </ActionForm>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Log · {formatDate(start)}</CardTitle>
              <DatePicker name="date" value={dayText} max={today} />
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>In</TH>
                  <TH>Out</TH>
                  <TH>Visitor</TH>
                  <TH>Here to see</TH>
                </TR>
              </THead>
              <TBody>
                {log.length === 0 ? <EmptyRow colSpan={4}>No visitors this day.</EmptyRow> : null}
                {log.map((v) => (
                  <TR key={v.id}>
                    <TD className="whitespace-nowrap text-sm">{time.format(v.signedInAt)}</TD>
                    <TD className="whitespace-nowrap text-sm text-muted-foreground">
                      {v.signedOutAt
                        ? v.signedOutAt.getTime() - v.signedInAt.getTime() > 86_400_000
                          ? formatDateTime(v.signedOutAt)
                          : time.format(v.signedOutAt)
                        : "On site"}
                    </TD>
                    <TD>
                      <span className="font-medium">{v.name}</span>
                      {v.phone ? <span className="block text-xs text-muted-foreground">{v.phone}</span> : null}
                    </TD>
                    <TD className="text-sm">
                      {v.toSee} <Badge variant="muted">{v.purpose}</Badge>
                      {visiting(v)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>

        <Card id="sign-in-visitor" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>Sign a visitor in</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={signInVisitor} resetOnSuccess className="flex flex-col gap-3">
              <Field label="Full name" htmlFor="v-name">
                <Input id="v-name" name="name" required maxLength={80} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Phone" htmlFor="v-phone">
                  <Input id="v-phone" name="phone" inputMode="tel" maxLength={20} />
                </Field>
                <Field label="Purpose" htmlFor="v-purpose">
                  <Select id="v-purpose" name="purpose" defaultValue="Parent visit">
                    {VISIT_PURPOSES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="Here to see" htmlFor="v-tosee">
                <Input id="v-tosee" name="toSee" placeholder="Bursary, Principal, Mr Okoro…" required maxLength={80} />
              </Field>
              <Field label="Student visited (optional)" htmlFor="v-student">
                <StudentPicker id="v-student" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Badge no." htmlFor="v-badge">
                  <Input id="v-badge" name="badgeNo" maxLength={10} />
                </Field>
                <Field label="Vehicle plate" htmlFor="v-vehicle">
                  <Input id="v-vehicle" name="vehicle" maxLength={20} placeholder="KSF 123 AB" />
                </Field>
              </div>
              <SubmitButton>Sign in</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
