import type { Metadata } from "next"
import Link from "next/link"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDate, fullName } from "@/lib/utils"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { ExportLink } from "@/components/forms/export-link"
import { Card } from "@/components/ui/card"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Alumni" }

/** Graduates, set by set: the year they left. */
export default async function AlumniPage({ searchParams }: { searchParams: Promise<{ q?: string; year?: string }> }) {
  await requireCapability("students.manage")
  const params = await searchParams
  const sets = await prisma.$queryRaw<{ year: number | null; n: number }[]>`
    SELECT EXTRACT(YEAR FROM "leftOn")::int AS year, COUNT(*)::int AS n
    FROM "Student" WHERE status = 'GRADUATED' GROUP BY 1 ORDER BY 1 DESC NULLS LAST`
  const year = Number(params.year) || null
  const where: Prisma.StudentWhereInput = {
    status: "GRADUATED",
    ...(year ? { leftOn: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } } : {}),
    ...(params.q
      ? {
          OR: [
            { firstName: { contains: params.q, mode: "insensitive" } },
            { lastName: { contains: params.q, mode: "insensitive" } },
            { admissionNo: { contains: params.q, mode: "insensitive" } },
          ],
        }
      : {}),
  }
  const alumni = await prisma.student.findMany({
    where,
    include: { house: true, guardians: { where: { isPrimary: true }, include: { parent: { include: { user: true } } } } },
    orderBy: [{ leftOn: "desc" }, { lastName: "asc" }],
    take: 300,
  })
  const total = sets.reduce((n, s) => n + s.n, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alumni"
        description="Every graduate, set by set, with their transcript. Students move here when their class graduates at the end of SSS 3."
        actions={<ExportLink href={`/api/export/alumni${year ? `?year=${year}` : ""}`}>Download (CSV)</ExportLink>}
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Graduates on record" value={total} />
        <Stat label="Sets" value={sets.filter((s) => s.year).length} tone="gold" />
        <Stat label="Latest set" value={sets[0]?.year ?? "—"} hint={sets[0] ? `${sets[0].n} graduates` : undefined} tone="green" />
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Name or admission no." />
        <UrlSelect
          name="year"
          placeholder="Every set"
          options={sets.filter((s) => s.year).map((s) => ({ value: String(s.year), label: `Class of ${s.year} (${s.n})` }))}
        />
      </div>
      {total === 0 ? (
        <EmptyState title="No graduates yet">When an SSS 3 class is graduated under Classes, its students are listed here.</EmptyState>
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Graduate</TH>
                <TH>Left</TH>
                <TH>House</TH>
                <TH>Family contact</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {alumni.length === 0 ? <EmptyRow colSpan={5}>No graduates match.</EmptyRow> : null}
              {alumni.map((a) => {
                const parent = a.guardians[0]?.parent.user
                return (
                  <TR key={a.id}>
                    <TD>
                      <Link href={`/students/${a.id}`} className="font-medium text-secondary hover:underline">
                        {fullName(a)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{a.admissionNo}</span>
                    </TD>
                    <TD className="text-sm">
                      {a.leftOn ? `Class of ${a.leftOn.getUTCFullYear()}` : "Year not recorded"}
                      <span className="block text-xs text-muted-foreground">
                        {[a.leftClass, a.leftOn ? formatDate(a.leftOn) : null].filter(Boolean).join(" · ")}
                      </span>
                    </TD>
                    <TD className="text-sm">{a.house?.name ?? "—"}</TD>
                    <TD className="text-sm">
                      {parent ? (
                        <>
                          {parent.name}
                          <span className="block text-xs text-muted-foreground">
                            {[parent.phone, parent.email].filter(Boolean).join(" · ")}
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </TD>
                    <TD className="text-right">
                      <Link href={`/students/${a.id}/transcript`} className="text-sm font-semibold text-secondary hover:underline">
                        Transcript
                      </Link>
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
