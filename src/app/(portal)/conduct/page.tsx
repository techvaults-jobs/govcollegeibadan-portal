import type { Metadata } from "next"
import Link from "next/link"
import { Trash2, Plus } from "lucide-react"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { formatDateTime, fullName } from "@/lib/utils"
import { deleteConduct } from "@/app/actions/conduct"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { ActionForm } from "@/components/forms/action-form"
import { ConductForm } from "@/components/forms/conduct-form"
import { UrlSelect } from "@/components/forms/url-filters"
import { Bars } from "@/components/charts/bars"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Conduct" }

export default async function ConductPage({ searchParams }: { searchParams: Promise<{ kind?: string; house?: string }> }) {
  const user = await requireCapability("conduct.record")
  const params = await searchParams
  const term = await getCurrentTerm()
  const inTerm: Prisma.ConductRecordWhereInput = term ? { termId: term.id } : {}
  const filter: Prisma.ConductRecordWhereInput = {
    ...inTerm,
    ...(params.kind === "MERIT" || params.kind === "INCIDENT" ? { kind: params.kind } : {}),
    ...(params.house ? { student: { houseId: params.house } } : {}),
  }
  const [counts, houses, byHouse, recent, incidentsByStudent] = await Promise.all([
    prisma.conductRecord.groupBy({ by: ["kind"], where: inTerm, _count: true }),
    prisma.house.findMany({ orderBy: { name: "asc" } }),
    prisma.$queryRaw<{ houseId: string | null; points: bigint }[]>`
      SELECT s."houseId", SUM(c.points)::bigint AS points FROM "ConductRecord" c JOIN "Student" s ON s.id = c."studentId"
      WHERE ${term ? term.id : null}::text IS NULL OR c."termId" = ${term?.id ?? null} GROUP BY 1`,
    prisma.conductRecord.findMany({
      where: filter,
      include: { student: { include: { classArm: true, house: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.conductRecord.groupBy({
      by: ["studentId"],
      where: { ...inTerm, kind: "INCIDENT" },
      _count: true,
      _sum: { points: true },
      orderBy: { _count: { studentId: "desc" } },
      take: 8,
    }),
  ])
  const merits = counts.find((c) => c.kind === "MERIT")?._count ?? 0
  const incidents = counts.find((c) => c.kind === "INCIDENT")?._count ?? 0
  const points = (houseId: string) => Number(byHouse.find((h) => h.houseId === houseId)?.points ?? 0)
  const ranked = [...houses].sort((a, b) => points(b.id) - points(a.id))
  const top = Math.max(1, ...houses.map((h) => Math.abs(points(h.id))))
  const toSupport = incidentsByStudent.filter((s) => s._count >= 2)
  const supportStudents = toSupport.length
    ? await prisma.student.findMany({ where: { id: { in: toSupport.map((s) => s.studentId) } }, include: { classArm: true } })
    : []
  const principal = can(user.role, "results.publish")

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conduct"
        description={`Merits and incidents${term ? ` for ${termLabel(term)}` : ""}. Points count for each student's house: merits add, incidents take away.`}
        actions={
          <JumpButton target="record-conduct">
            <Plus /> Record a merit or incident
          </JumpButton>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Merits this term" value={merits} tone="green" />
        <Stat label="Incidents this term" value={incidents} tone="maroon" />
        <Stat
          label="Leading house"
          value={ranked[0] && points(ranked[0].id) > 0 ? ranked[0].name : "—"}
          hint={ranked[0] ? `${points(ranked[0].id)} points` : undefined}
          tone="gold"
        />
        <Stat label="Students to support" value={toSupport.length} hint="Two or more incidents this term" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>House points</CardTitle>
                <CardDescription>This term, from merits and incidents.</CardDescription>
              </CardHeader>
              <CardContent>
                <Bars
                  caption="Conduct points for each house this term"
                  max={top}
                  rows={ranked.map((h) => ({ label: h.name, value: Math.max(0, points(h.id)), display: String(points(h.id)) }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Students to support</CardTitle>
                <CardDescription>Two or more incidents this term: worth a word with the form teacher or parents.</CardDescription>
              </CardHeader>
              <ul className="divide-y border-t">
                {toSupport.length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted-foreground">No one at the moment.</li>
                ) : null}
                {toSupport.map((s) => {
                  const st = supportStudents.find((x) => x.id === s.studentId)
                  return st ? (
                    <li key={s.studentId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                      <Link href={`/students/${st.id}`} className="min-w-0 truncate font-medium text-secondary hover:underline">
                        {fullName(st)} <span className="text-muted-foreground">· {st.classArm?.name}</span>
                      </Link>
                      <Badge variant="danger">{s._count} incidents</Badge>
                    </li>
                  ) : null
                })}
              </ul>
            </Card>
          </div>

          <div className="flex flex-wrap gap-2">
            <UrlSelect
              name="kind"
              placeholder="Merits and incidents"
              options={[
                { value: "MERIT", label: "Merits" },
                { value: "INCIDENT", label: "Incidents" },
              ]}
            />
            <UrlSelect name="house" placeholder="All houses" options={houses.map((h) => ({ value: h.id, label: h.name }))} />
          </div>
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Record</TH>
                  <TH className="text-right">Points</TH>
                  <TH>When</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {recent.length === 0 ? <EmptyRow colSpan={5}>Nothing recorded yet this term.</EmptyRow> : null}
                {recent.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/students/${r.studentId}`} className="font-medium text-secondary hover:underline">
                        {fullName(r.student)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {r.student.classArm?.name} · {r.student.house?.name ?? "No house"}
                      </span>
                    </TD>
                    <TD className="text-sm">
                      <Badge variant={r.kind === "MERIT" ? "success" : "danger"}>{r.category}</Badge>
                      <span className="mt-1 block">{r.description}</span>
                      {r.sanction ? <span className="block text-xs text-muted-foreground">Sanction: {r.sanction}</span> : null}
                    </TD>
                    <TD className={`text-right font-semibold tabular-nums ${r.points > 0 ? "text-emerald-700" : "text-maroon"}`}>
                      {r.points > 0 ? `+${r.points}` : r.points}
                    </TD>
                    <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</TD>
                    <TD className="text-right">
                      {r.recordedById === user.id || principal ? (
                        <ActionForm
                          action={deleteConduct}
                          confirm={`Remove this ${r.kind === "MERIT" ? "merit" : "incident"}? Use this only for a mistake.`}
                        >
                          <input type="hidden" name="recordId" value={r.id} />
                          <button
                            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                            aria-label="Remove record"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </ActionForm>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
        <Card id="record-conduct" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>Record</CardTitle>
          </CardHeader>
          <CardContent>
            <ConductForm />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
