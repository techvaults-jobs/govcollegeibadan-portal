import type { Metadata } from "next"
import Link from "next/link"
import { photoUrl, photoVersions } from "@/lib/photos"
import { PhotoUpload } from "@/components/forms/photo-upload"
import { Avatar } from "@/components/ui/avatar"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { TERM_LABELS, getCurrentTerm, termLabel } from "@/lib/terms"
import { formatDate, fullName, naira, ordinal } from "@/lib/utils"
import { updateStudent, linkParent, unlinkParent, resetLogin } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentFields } from "@/components/students/student-fields"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Student" }

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCapability("students.view")
  const { id } = await params
  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      classArm: true,
      house: true,
      user: true,
      wallet: true,
      guardians: { include: { parent: { include: { user: true } } } },
      invoices: { include: { term: { include: { session: true } } }, orderBy: { createdAt: "desc" } },
      reports: { include: { term: { include: { session: true } } }, orderBy: { createdAt: "desc" } },
    },
  })
  if (!student) notFound()
  const manage = can(user.role, "students.manage")
  const term = await getCurrentTerm()
  const [attendance, missed] = term
    ? await Promise.all([
        prisma.attendance.groupBy({ by: ["status"], where: { studentId: id, termId: term.id }, _count: true }),
        prisma.attendance.findMany({
          where: { studentId: id, termId: term.id, status: { in: ["ABSENT", "LATE", "EXCUSED"] } },
          orderBy: { date: "desc" },
          take: 8,
        }),
      ])
    : [[], []]
  const photos = await photoVersions("STUDENT", [student.id])
  const photo = photos.has(student.id) ? photoUrl("STUDENT", student.id, photos.get(student.id)!) : null
  const marked = (status: string) => attendance.find((a) => a.status === status)?._count ?? 0
  const daysMarked = attendance.reduce((sum, a) => sum + a._count, 0)
  const [classes, houses] = manage
    ? await Promise.all([
        prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }),
        prisma.house.findMany({ orderBy: { name: "asc" } }),
      ])
    : [[], []]

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/students", label: "All students" }}
        title={fullName(student)}
        description={`${student.admissionNo} · ${student.classArm?.name ?? "No class"} · ${student.house?.name ?? "No"} House · ${student.isBoarder ? "Boarder" : "Day student"}`}
        actions={
          <>
            <StatusBadge status={student.status} />
            {manage ? (
              <Link
                href={`/students/id-cards?student=${student.id}`}
                className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-semibold hover:bg-muted"
              >
                Print ID card
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {manage ? (
            <Card>
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <ActionForm action={updateStudent} className="space-y-4">
                  <input type="hidden" name="id" value={student.id} />
                  <StudentFields classes={classes} houses={houses} student={student} />
                  <SubmitButton>Save changes</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {can(user.role, "fees.view") ? (
            <Card>
              <CardHeader>
                <CardTitle>Fees</CardTitle>
              </CardHeader>
              <Table>
                <THead>
                  <TR>
                    <TH>Term</TH>
                    <TH className="text-right">Total</TH>
                    <TH className="text-right">Balance</TH>
                    <TH>Status</TH>
                  </TR>
                </THead>
                <TBody>
                  {student.invoices.length === 0 ? <EmptyRow colSpan={4}>No invoices.</EmptyRow> : null}
                  {student.invoices.map((i) => (
                    <TR key={i.id}>
                      <TD>
                        <Link href={`/fees/invoices/${i.id}`} className="text-secondary hover:underline">
                          {termLabel(i.term)}
                        </Link>
                      </TD>
                      <TD className="text-right">{naira(i.totalKobo)}</TD>
                      <TD className="text-right font-semibold">{naira(i.totalKobo - i.paidKobo)}</TD>
                      <TD>
                        <StatusBadge status={i.status} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Results</CardTitle>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Term</TH>
                  <TH>Class</TH>
                  <TH className="text-right">Average</TH>
                  <TH className="text-right">Position</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {student.reports.length === 0 ? <EmptyRow colSpan={5}>No report cards yet.</EmptyRow> : null}
                {student.reports.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/results/report/${student.id}/${r.termId}`} className="text-secondary hover:underline">
                        {TERM_LABELS[r.term.name]} {r.term.session.name}
                      </Link>
                    </TD>
                    <TD>{r.classArmName}</TD>
                    <TD className="text-right">{r.average.toFixed(2)}%</TD>
                    <TD className="text-right">{r.position ? `${ordinal(r.position)} / ${r.classSize}` : "—"}</TD>
                    <TD>
                      <StatusBadge status={r.status} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Photo</CardTitle>
            </CardHeader>
            <CardContent>
              {manage ? (
                <PhotoUpload
                  type="student"
                  ownerId={student.id}
                  current={photo}
                  initials={`${student.firstName[0]}${student.lastName[0]}`}
                />
              ) : (
                <Avatar src={photo} initials={`${student.firstName[0]}${student.lastName[0]}`} className="h-28 w-[5.6rem] text-2xl" />
              )}
            </CardContent>
          </Card>
          {term ? (
            <Card>
              <CardHeader>
                <CardTitle>Attendance · {termLabel(term)}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {daysMarked === 0 ? (
                  <p className="text-muted-foreground">No registers marked this term yet.</p>
                ) : (
                  <>
                    <p>
                      <span className="font-heading text-2xl font-bold text-navy">
                        {Math.round(((marked("PRESENT") + marked("LATE")) / daysMarked) * 100)}%
                      </span>{" "}
                      <span className="text-muted-foreground">present over {daysMarked} days</span>
                    </p>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        ["Present", marked("PRESENT"), "text-emerald-700"],
                        ["Late", marked("LATE"), "text-amber-600"],
                        ["Absent", marked("ABSENT"), "text-maroon"],
                        ["Excused", marked("EXCUSED"), "text-navy"],
                      ].map(([label, n, tone]) => (
                        <div key={label} className="rounded-md bg-muted/50 py-2">
                          <p className={`font-heading text-lg font-bold ${tone}`}>{n}</p>
                          <p className="text-xs text-muted-foreground">{label}</p>
                        </div>
                      ))}
                    </div>
                    {missed.length ? (
                      <ul className="divide-y rounded-md border">
                        {missed.map((m) => (
                          <li key={m.id} className="flex items-center justify-between px-3 py-1.5">
                            <span>{formatDate(m.date)}</span>
                            <StatusBadge status={m.status} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Parents &amp; guardians</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {student.guardians.length === 0 ? <p className="text-sm text-muted-foreground">No parent linked.</p> : null}
              {student.guardians.map((g) => (
                <div key={g.id} className="flex items-start justify-between gap-2 rounded-md border p-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {g.parent.user.name} <Badge variant="muted">{g.relationship}</Badge>
                    </p>
                    <p className="text-muted-foreground">{g.parent.user.email}</p>
                    <p className="text-muted-foreground">{g.parent.user.phone}</p>
                  </div>
                  {can(user.role, "parents.manage") ? (
                    <ActionForm action={unlinkParent} confirm={`Unlink ${g.parent.user.name}?`}>
                      <input type="hidden" name="id" value={g.id} />
                      <SubmitButton size="sm" variant="ghost" pendingText="…">
                        Unlink
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              ))}
              {can(user.role, "parents.manage") ? (
                <ActionForm action={linkParent} resetOnSuccess className="flex flex-col gap-2 border-t pt-3">
                  <input type="hidden" name="studentId" value={student.id} />
                  <Input name="parentEmail" type="email" placeholder="Parent's email" required aria-label="Parent's email" />
                  <Input name="relationship" placeholder="Relationship (Father, Mother, Guardian)" aria-label="Relationship" />
                  <SubmitButton variant="outline" size="sm">
                    Link parent
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Login</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>
                Username: <span className="font-mono font-semibold">{student.user?.username ?? "—"}</span>
              </p>
              {student.user && manage ? (
                <ActionForm action={resetLogin} inlineResult confirm="Give this student a new temporary password?">
                  <input type="hidden" name="userId" value={student.user.id} />
                  <SubmitButton size="sm" variant="outline">
                    Reset password
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </CardContent>
          </Card>
          {student.wallet && can(user.role, "buttery.manage") ? (
            <Card>
              <CardHeader>
                <CardTitle>Buttery card</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                <Link href={`/buttery/cards/${student.wallet.id}`} className="font-semibold text-secondary hover:underline">
                  {naira(student.wallet.balanceKobo)} on card
                </Link>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}
