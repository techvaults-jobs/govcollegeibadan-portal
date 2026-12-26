import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { APPLICATION_LABELS, APPLICATION_TONE, levelLabel } from "@/lib/options"
import { formatDate, formatDateTime } from "@/lib/utils"
import { shortlistApplication, recordExamScore, decideApplication, enrolApplication } from "@/app/actions/admissions"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Combobox } from "@/components/ui/combobox"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Application" }

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("admissions.manage")
  const { id } = await params
  const app = await prisma.application.findUnique({ where: { id } })
  if (!app) notFound()
  const [arms, houses] = await Promise.all([
    prisma.classArm.findMany({
      where: { level: app.level },
      orderBy: { arm: "asc" },
      include: { _count: { select: { students: { where: { status: "ACTIVE" } } } } },
    }),
    prisma.house.findMany({ orderBy: { name: "asc" } }),
  ])
  const open = !["ENROLLED", "WITHDRAWN"].includes(app.status)
  const rows: [string, string][] = [
    ["Date of birth", formatDate(app.dateOfBirth)],
    ["Gender", app.gender === "MALE" ? "Male" : "Female"],
    ["Class applied for", levelLabel(app.level)],
    ["Boarding", app.boarder ? "Boarder" : "Day student"],
    ["Current school", app.currentSchool ?? "—"],
    ["Parent / guardian", `${app.parentName} (${app.relationship})`],
    ["Phone", app.parentPhone],
    ["Email", app.parentEmail ?? "—"],
    ["Address", app.address ?? "—"],
    ["Received", formatDateTime(app.createdAt)],
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/admissions", label: "All applications" }}
        title={`${app.lastName.toUpperCase()} ${app.firstName}${app.otherNames ? ` ${app.otherNames}` : ""}`}
        description={`Application ${app.number}`}
        actions={
          <>
            <Badge variant={APPLICATION_TONE[app.status]} className="h-fit self-center">
              {APPLICATION_LABELS[app.status]}
            </Badge>
            {app.status === "ADMITTED" || app.status === "ENROLLED" ? (
              <Link
                href={`/admissions/${app.id}/letter`}
                className="inline-flex h-10 items-center justify-center rounded-md border px-4 text-sm font-semibold hover:bg-muted"
              >
                Admission letter
              </Link>
            ) : null}
            {app.studentId ? (
              <Link
                href={`/students/${app.studentId}`}
                className="inline-flex h-10 items-center justify-center rounded-md border px-4 text-sm font-semibold hover:bg-muted"
              >
                Student record
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-3 gap-3 py-2 text-sm">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="col-span-2 font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {app.examAt ? (
              <p className="mt-4 rounded-md bg-navy-50 p-3 text-sm">
                Entrance exam: <strong>{formatDateTime(app.examAt)}</strong>
                {app.examVenue ? `, ${app.examVenue}` : ""}
                {app.score != null ? (
                  <>
                    {" "}
                    · Score <strong>{app.score}</strong>
                  </>
                ) : null}
              </p>
            ) : null}
            {app.message ? (
              <p className="mt-3 text-sm">
                <span className="text-muted-foreground">Message the family sees:</span> {app.message}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {open && ["SUBMITTED", "SHORTLISTED", "WAITLISTED"].includes(app.status) ? (
            <Card>
              <CardHeader>
                <CardTitle>Invite to the entrance exam</CardTitle>
                <CardDescription>The family sees the date, time and venue on the status page.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={shortlistApplication} className="flex flex-col gap-3">
                  <input type="hidden" name="applicationId" value={app.id} />
                  <Field label="Date and time" htmlFor="examAt">
                    <Input
                      id="examAt"
                      name="examAt"
                      type="datetime-local"
                      required
                      defaultValue={app.examAt ? new Date(app.examAt.getTime() + 3_600_000).toISOString().slice(0, 16) : undefined}
                    />
                  </Field>
                  <Field label="Venue" htmlFor="examVenue">
                    <Input
                      id="examVenue"
                      name="examVenue"
                      required
                      defaultValue={app.examVenue ?? "School hall, Government College Ibadan"}
                    />
                  </Field>
                  <Field label="What to bring" htmlFor="message">
                    <Textarea
                      id="message"
                      name="message"
                      rows={2}
                      defaultValue="Please bring a pencil, an eraser and a passport photograph."
                    />
                  </Field>
                  <SubmitButton>Send invitation</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {["SHORTLISTED", "EXAM_TAKEN"].includes(app.status) ? (
            <Card>
              <CardHeader>
                <CardTitle>Exam score</CardTitle>
              </CardHeader>
              <CardContent>
                <ActionForm action={recordExamScore} className="flex gap-2">
                  <input type="hidden" name="applicationId" value={app.id} />
                  <Input
                    name="score"
                    inputMode="decimal"
                    placeholder="Out of 100"
                    defaultValue={app.score ?? ""}
                    aria-label="Score out of 100"
                    required
                  />
                  <SubmitButton variant="outline">Save score</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {open && app.status !== "ADMITTED" ? (
            <Card>
              <CardHeader>
                <CardTitle>Decision</CardTitle>
                <CardDescription>Leave the message empty to use the standard wording.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={decideApplication} className="flex flex-col gap-3">
                  <input type="hidden" name="applicationId" value={app.id} />
                  <Field label="Decision" htmlFor="decision">
                    <Select id="decision" name="decision" defaultValue="ADMITTED">
                      <option value="ADMITTED">Offer admission</option>
                      <option value="WAITLISTED">Waiting list</option>
                      <option value="NOT_ADMITTED">Not offered admission</option>
                    </Select>
                  </Field>
                  <Field label="Message for the family (optional)" htmlFor="decision-message">
                    <Textarea id="decision-message" name="message" rows={3} maxLength={500} />
                  </Field>
                  <SubmitButton>Save decision</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
          {app.status === "ADMITTED" ? (
            <Card className="border-emerald-300">
              <CardHeader>
                <CardTitle>Enrol</CardTitle>
                <CardDescription>
                  Creates the student record and login{app.parentEmail ? `, and a parent login for ${app.parentEmail}` : ""}. Do this once
                  the family accepts.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm
                  action={enrolApplication}
                  inlineResult
                  confirm={`Enrol ${app.firstName} ${app.lastName}? This creates their student record and logins.`}
                  className="flex flex-col gap-3"
                >
                  <input type="hidden" name="applicationId" value={app.id} />
                  <Field label="Class" htmlFor="classArmId">
                    <Combobox
                      id="classArmId"
                      name="classArmId"
                      required
                      options={arms.map((a) => ({ value: a.id, label: a.name, hint: `${a._count.students} students` }))}
                    />
                  </Field>
                  <Field label="House" htmlFor="houseId">
                    <Combobox
                      id="houseId"
                      name="houseId"
                      emptyLabel="Assign later"
                      options={houses.map((h) => ({ value: h.id, label: h.name }))}
                    />
                  </Field>
                  <SubmitButton>Enrol {app.firstName}</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}
