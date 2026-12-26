import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Printer } from "lucide-react"
import { requireUser, canSeeStudent, familyStudentIds } from "@/lib/session"
import { can } from "@/lib/roles"
import { loadReportCard } from "@/lib/report-card"
import { PROMOTION_LABELS, suggestedComment } from "@/lib/reports"
import { saveReportComments } from "@/app/actions/results"
import { ReportCard } from "@/components/results/report-card"
import { PrintButton } from "@/components/forms/print-button"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Textarea, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { StatusBadge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Report Card" }

const TRAITS = ["Punctuality", "Neatness", "Honesty", "Politeness", "Attentiveness", "Leadership", "Sports", "Handwriting"]

export default async function ReportCardPage({ params }: { params: Promise<{ studentId: string; termId: string }> }) {
  const user = await requireUser()
  const { studentId, termId } = await params
  if (!(await canSeeStudent(user, studentId))) notFound()
  const data = await loadReportCard(studentId, termId)
  if (!data) notFound()

  // Families see a report only once it is published.
  const isFamily = (await familyStudentIds(user)) !== null
  if (isFamily && data.report.status !== "PUBLISHED") notFound()

  const isPrincipal = can(user.role, "results.publish")
  const isFormTeacher = !!user.staffId && data.report.student.classArm?.formTeacherId === user.staffId
  const canEdit = !isFamily && (isPrincipal || isFormTeacher)
  const traits = (data.report.traits ?? {}) as Record<string, number>

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <StatusBadge status={data.report.status} />
        <PrintButton>
          <Printer /> Print report card
        </PrintButton>
      </div>
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <ReportCard data={data} />
        </div>
        {canEdit ? (
          <Card className="no-print h-fit">
            <CardHeader>
              <CardTitle>Remarks &amp; ratings</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={saveReportComments} className="flex flex-col gap-3">
                <input type="hidden" name="reportId" value={data.report.id} />
                <Field label="Form teacher's remark" htmlFor="ftc" hint={`Suggestion: ${suggestedComment(data.report.average)}`}>
                  <Textarea id="ftc" name="formTeacherComment" defaultValue={data.report.formTeacherComment ?? ""} />
                </Field>
                {isPrincipal ? (
                  <Field label="Principal's remark" htmlFor="pc">
                    <Textarea id="pc" name="principalComment" defaultValue={data.report.principalComment ?? ""} />
                  </Field>
                ) : null}
                {isPrincipal && data.cumulative ? (
                  <Field
                    label="Promotion"
                    htmlFor="promotion"
                    hint={
                      data.report.cumulativeAverage != null ? `Cumulative average ${data.report.cumulativeAverage.toFixed(1)}%` : undefined
                    }
                  >
                    <Select id="promotion" name="promotion" defaultValue={data.report.promotion ?? ""}>
                      <option value="">Not decided</option>
                      {Object.entries(PROMOTION_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <Field label={`Days present${data.report.term.daysOpened ? ` (of ${data.report.term.daysOpened})` : ""}`} htmlFor="tp">
                  <Input id="tp" name="timesPresent" type="number" min={0} defaultValue={data.report.timesPresent ?? ""} />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  {TRAITS.map((t) => (
                    <Field key={t} label={t} htmlFor={`t-${t}`}>
                      <Select id={`t-${t}`} name={`trait_${t}`} defaultValue={traits[t]?.toString() ?? ""}>
                        <option value="">—</option>
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ))}
                </div>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
