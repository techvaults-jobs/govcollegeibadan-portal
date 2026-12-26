import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName, ordinal } from "@/lib/utils"
import { compileReports, setReportsPublished } from "@/app/actions/results"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { TermSelect, resolveTerm } from "@/components/fees/term-select"
import { UrlSelect } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card } from "@/components/ui/card"
import { StatusBadge, Badge } from "@/components/ui/badge"
import { PROMOTION_LABELS } from "@/lib/reports"
import { ExportLink } from "@/components/forms/export-link"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Report Cards" }

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ class?: string; term?: string; view?: string }> }) {
  const user = await requireCapability("results.compile")
  const params = await searchParams
  const term = await resolveTerm(params.term)
  if (!term) return <EmptyState title="No term yet" />
  const isPrincipal = can(user.role, "results.publish")

  const arms = await prisma.classArm.findMany({
    where: isPrincipal ? {} : { formTeacherId: user.staffId ?? "__none__" },
    orderBy: [{ level: "asc" }, { arm: "asc" }],
  })
  const arm = arms.find((a) => a.id === params.class) ?? (arms.length === 1 ? arms[0] : undefined)

  const header = (
    <PageHeader
      title="Report Cards"
      description="Compile positions and averages from the scores entered, add remarks, then publish to parents and students."
      actions={<TermSelect />}
    />
  )
  if (arms.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="You are not a form teacher">Only form teachers and the principal compile report cards.</EmptyState>
      </div>
    )

  const filters = (
    <div className="flex flex-wrap gap-2">
      <UrlSelect name="class" placeholder="Choose class" options={arms.map((a) => ({ value: a.id, label: a.name }))} />
      {arm ? (
        <UrlSelect
          name="view"
          options={[
            { value: "", label: "Report list" },
            { value: "broadsheet", label: "Broadsheet" },
          ]}
        />
      ) : null}
    </div>
  )
  if (!arm)
    return (
      <div className="space-y-6">
        {header}
        {filters}
      </div>
    )

  const [students, reports] = await Promise.all([
    prisma.student.findMany({ where: { classArmId: arm.id, status: "ACTIVE" }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    prisma.termReport.findMany({ where: { termId: term.id, student: { classArmId: arm.id } } }),
  ])
  const byStudent = new Map(reports.map((r) => [r.studentId, r]))
  const published = reports.filter((r) => r.status === "PUBLISHED").length
  const annual = term.name === "THIRD"
  const repeating = reports.filter((r) => r.promotion === "REPEAT").length
  const onTrial = reports.filter((r) => r.promotion === "PROMOTED_ON_TRIAL").length
  const ordered = [...students].sort((a, b) => (byStudent.get(a.id)?.position ?? 999) - (byStudent.get(b.id)?.position ?? 999))

  return (
    <div className="space-y-6">
      {header}
      {filters}
      <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${annual ? "xl:grid-cols-5" : "sm:grid-cols-3"}`}>
        <Stat label="Students" value={students.length} />
        <Stat label="Compiled" value={reports.length} tone="gold" />
        <Stat label="Published" value={published} tone="green" />
        {annual ? (
          <>
            <Stat label="Promoted on trial" value={onTrial} tone="gold" />
            <Stat label="To repeat" value={repeating} tone="maroon" />
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionForm action={compileReports}>
          <input type="hidden" name="classArmId" value={arm.id} />
          <input type="hidden" name="termId" value={term.id} />
          <SubmitButton variant="secondary" pendingText="Compiling…">
            {reports.length ? "Recompile from latest scores" : "Compile report cards"}
          </SubmitButton>
        </ActionForm>
        {reports.length ? <ExportLink href={`/api/export/broadsheet?term=${term.id}&class=${arm.id}`}>Broadsheet (CSV)</ExportLink> : null}
        {isPrincipal && reports.length ? (
          <ActionForm
            action={setReportsPublished}
            confirm={
              published === reports.length
                ? `Withdraw ${arm.name} results from parents?`
                : `Publish ${arm.name} results to parents and students?`
            }
          >
            <input type="hidden" name="classArmId" value={arm.id} />
            <input type="hidden" name="termId" value={term.id} />
            <input type="hidden" name="publish" value={published === reports.length ? "0" : "1"} />
            <SubmitButton variant={published === reports.length ? "outline" : "default"}>
              {published === reports.length ? "Withdraw results" : "Publish results"}
            </SubmitButton>
          </ActionForm>
        ) : null}
      </div>
      {params.view === "broadsheet" ? (
        <Broadsheet
          armId={arm.id}
          termId={term.id}
          students={ordered.map((s) => ({
            id: s.id,
            name: fullName(s),
            position: byStudent.get(s.id)?.position ?? null,
            average: byStudent.get(s.id)?.average ?? null,
          }))}
        />
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Pos.</TH>
                <TH>Student</TH>
                <TH className="text-right">Subjects</TH>
                <TH className="text-right">Total</TH>
                <TH className="text-right">Average</TH>
                {annual ? (
                  <>
                    <TH className="text-right">Cum. avg</TH>
                    <TH className="text-right">Annual pos.</TH>
                    <TH>Promotion</TH>
                  </>
                ) : null}
                <TH>Remarks</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {ordered.map((s) => {
                const r = byStudent.get(s.id)
                return (
                  <TR key={s.id}>
                    <TD className="font-bold text-maroon">{r?.position ? ordinal(r.position) : "—"}</TD>
                    <TD>
                      {r ? (
                        <Link href={`/results/report/${s.id}/${term.id}`} className="font-medium text-secondary hover:underline">
                          {fullName(s)}
                        </Link>
                      ) : (
                        <span className="font-medium">{fullName(s)}</span>
                      )}
                      <p className="text-xs text-muted-foreground">{s.admissionNo}</p>
                    </TD>
                    <TD className="text-right">{r?.subjectsTaken ?? "—"}</TD>
                    <TD className="text-right">{r?.totalScore ?? "—"}</TD>
                    <TD className="text-right font-semibold">{r ? `${r.average.toFixed(2)}%` : "—"}</TD>
                    {annual ? (
                      <>
                        <TD className="text-right font-semibold">
                          {r?.cumulativeAverage != null ? `${r.cumulativeAverage.toFixed(2)}%` : "—"}
                        </TD>
                        <TD className="text-right">{r?.annualPosition ? ordinal(r.annualPosition) : "—"}</TD>
                        <TD>
                          {r?.promotion ? (
                            <Badge
                              variant={r.promotion === "REPEAT" ? "danger" : r.promotion === "PROMOTED_ON_TRIAL" ? "warning" : "success"}
                            >
                              {PROMOTION_LABELS[r.promotion]}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TD>
                      </>
                    ) : null}
                    <TD className="text-xs">
                      {r
                        ? (r.formTeacherComment ? "✓ Teacher" : "✗ Teacher") + (r.principalComment ? " · ✓ Principal" : " · ✗ Principal")
                        : ""}
                    </TD>
                    <TD>{r ? <StatusBadge status={r.status} /> : <span className="text-xs text-muted-foreground">No scores</span>}</TD>
                  </TR>
                )
              })}
              {ordered.length === 0 ? <EmptyRow colSpan={annual ? 10 : 7}>No students in this class.</EmptyRow> : null}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  )
}

/** Students down, subjects across: the sheet the principal signs off at the end of term. */
async function Broadsheet({
  armId,
  termId,
  students,
}: {
  armId: string
  termId: string
  students: { id: string; name: string; position: number | null; average: number | null }[]
}) {
  const [offerings, scores] = await Promise.all([
    prisma.classSubject.findMany({ where: { classArmId: armId }, include: { subject: true }, orderBy: { subject: { name: "asc" } } }),
    prisma.score.findMany({ where: { termId, student: { classArmId: armId } }, select: { studentId: true, subjectId: true, total: true } }),
  ])
  const taken = offerings.filter((o) => scores.some((s) => s.subjectId === o.subjectId))
  const cell = new Map(scores.map((s) => [`${s.studentId}:${s.subjectId}`, s.total]))
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-navy text-white">
            <tr>
              <th className="sticky left-0 bg-navy px-2 py-2 text-left">Student</th>
              {taken.map((o) => (
                <th key={o.id} className="px-1.5 py-2" title={o.subject.name}>
                  {o.subject.code}
                </th>
              ))}
              <th className="px-2">Avg</th>
              <th className="px-2">Pos</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => (
              <tr key={s.id} className={i % 2 ? "bg-muted/40" : ""}>
                <td className="sticky left-0 whitespace-nowrap bg-inherit px-2 py-1 font-medium">{s.name}</td>
                {taken.map((o) => {
                  const v = cell.get(`${s.id}:${o.subjectId}`)
                  return (
                    <td key={o.id} className={`px-1.5 text-center ${v != null && v < 40 ? "font-semibold text-red-700" : ""}`}>
                      {v ?? "·"}
                    </td>
                  )
                })}
                <td className="px-2 text-center font-semibold">{s.average?.toFixed(1) ?? "—"}</td>
                <td className="px-2 text-center font-bold text-maroon">{s.position ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
