import type { Metadata } from "next"
import Link from "next/link"
import type { ApplicationStatus, ClassLevel, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { APPLICATION_LABELS, APPLICATION_TONE, CLASS_LEVELS, levelLabel } from "@/lib/options"
import { formatDate } from "@/lib/utils"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Admissions" }

export default async function AdmissionsPage({ searchParams }: { searchParams: Promise<{ status?: string; level?: string; q?: string }> }) {
  await requireCapability("admissions.manage")
  const params = await searchParams
  const status = params.status && params.status in APPLICATION_LABELS ? (params.status as ApplicationStatus) : undefined
  const level = CLASS_LEVELS.includes(params.level as ClassLevel) ? (params.level as ClassLevel) : undefined
  const where: Prisma.ApplicationWhereInput = {
    ...(status ? { status } : {}),
    ...(level ? { level } : {}),
    ...(params.q
      ? {
          OR: [
            { firstName: { contains: params.q, mode: "insensitive" } },
            { lastName: { contains: params.q, mode: "insensitive" } },
            { number: { contains: params.q, mode: "insensitive" } },
            { parentPhone: { contains: params.q.replace(/\D/g, "") || params.q } },
          ],
        }
      : {}),
  }
  const [counts, apps] = await Promise.all([
    prisma.application.groupBy({ by: ["status"], _count: true }),
    prisma.application.findMany({ where, orderBy: [{ createdAt: "desc" }], take: 200 }),
  ])
  const count = (s: ApplicationStatus) => counts.find((c) => c.status === s)?._count ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admissions"
        description="Applications made on the public website: shortlist for the entrance exam, record scores, decide, then enrol the children who accept."
        actions={
          <a
            href="/apply"
            target="_blank"
            className="inline-flex h-10 items-center justify-center rounded-md border px-4 text-sm font-semibold hover:bg-muted"
          >
            Open the application form
          </a>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="New applications" value={count("SUBMITTED")} tone="gold" />
        <Stat label="Invited to the exam" value={count("SHORTLISTED")} />
        <Stat label="Offered admission" value={count("ADMITTED")} tone="green" hint={`${count("ENROLLED")} enrolled`} />
        <Stat label="Waiting list" value={count("WAITLISTED")} tone="maroon" />
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Name, number or phone" />
        <UrlSelect
          name="status"
          placeholder="Every stage"
          options={Object.entries(APPLICATION_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <UrlSelect name="level" placeholder="Every class" options={CLASS_LEVELS.map((l) => ({ value: l, label: levelLabel(l) }))} />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Applicant</TH>
              <TH>Class</TH>
              <TH>Parent</TH>
              <TH>Received</TH>
              <TH className="text-right">Score</TH>
              <TH>Stage</TH>
            </TR>
          </THead>
          <TBody>
            {apps.length === 0 ? <EmptyRow colSpan={6}>No applications match.</EmptyRow> : null}
            {apps.map((a) => (
              <TR key={a.id}>
                <TD>
                  <Link href={`/admissions/${a.id}`} className="font-medium text-secondary hover:underline">
                    {a.lastName.toUpperCase()} {a.firstName}
                  </Link>
                  <span className="block font-mono text-xs text-muted-foreground">{a.number}</span>
                </TD>
                <TD>
                  {levelLabel(a.level)}
                  <span className="block text-xs text-muted-foreground">{a.boarder ? "Boarder" : "Day"}</span>
                </TD>
                <TD className="text-sm">
                  {a.parentName}
                  <span className="block text-xs text-muted-foreground">{a.parentPhone}</span>
                </TD>
                <TD className="whitespace-nowrap text-sm text-muted-foreground">{formatDate(a.createdAt)}</TD>
                <TD className="text-right font-semibold tabular-nums">{a.score ?? "—"}</TD>
                <TD>
                  <Badge variant={APPLICATION_TONE[a.status]}>{APPLICATION_LABELS[a.status]}</Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}
