import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { TERM_LABELS } from "@/lib/terms"
import { fullName, ordinal } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = { title: "Results" }

export default async function MyResultsPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  if (ids.length === 0) return <EmptyState title="No student linked" />
  const students = await prisma.student.findMany({
    where: { id: { in: ids } },
    include: {
      reports: {
        where: { status: "PUBLISHED" },
        include: { term: { include: { session: true } } },
        orderBy: [{ term: { session: { name: "desc" } } }, { term: { name: "desc" } }],
      },
    },
  })
  return (
    <div className="space-y-6">
      <PageHeader title="Results" description="Report cards appear here once the principal publishes them. Open one to view or print it." />
      {students.map((s) => (
        <Card key={s.id}>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{fullName(s)}</CardTitle>
            <Link href={`/students/${s.id}/transcript`} className="text-sm font-semibold text-secondary hover:underline">
              Full transcript
            </Link>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Term</TH>
                <TH>Class</TH>
                <TH className="text-right">Average</TH>
                <TH className="text-right">Position</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {s.reports.length === 0 ? <EmptyRow colSpan={5}>No published results yet.</EmptyRow> : null}
              {s.reports.map((r) => (
                <TR key={r.id}>
                  <TD>
                    {TERM_LABELS[r.term.name]} {r.term.session.name}
                  </TD>
                  <TD>{r.classArmName}</TD>
                  <TD className="text-right font-semibold">{r.average.toFixed(2)}%</TD>
                  <TD className="text-right">{r.position ? `${ordinal(r.position)} of ${r.classSize}` : "—"}</TD>
                  <TD className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/results/report/${s.id}/${r.termId}`}>View report</Link>
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ))}
    </div>
  )
}
