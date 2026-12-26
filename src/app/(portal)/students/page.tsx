import type { Metadata } from "next"
import Link from "next/link"
import { Plus, Upload, IdCard } from "lucide-react"
import type { Prisma, StudentStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName, labelize } from "@/lib/utils"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/ui/badge"
import { Pager } from "@/components/ui/pager"
import { ExportLink } from "@/components/forms/export-link"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Students" }

const PAGE_SIZE = 50
type Params = { q?: string; class?: string; house?: string; boarding?: string; status?: string; page?: string }

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireCapability("students.view")
  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const status = (["ACTIVE", "GRADUATED", "WITHDRAWN", "SUSPENDED"] as StudentStatus[]).includes(params.status as StudentStatus)
    ? (params.status as StudentStatus)
    : "ACTIVE"

  const where: Prisma.StudentWhereInput = {
    status,
    ...(params.class ? { classArmId: params.class } : {}),
    ...(params.house ? { houseId: params.house } : {}),
    ...(params.boarding ? { isBoarder: params.boarding === "boarder" } : {}),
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
  const [students, count, classes, houses, totals] = await Promise.all([
    prisma.student.findMany({
      where,
      include: { classArm: true, house: true },
      orderBy: [{ classArm: { name: "asc" } }, { lastName: "asc" }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.student.count({ where }),
    prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }),
    prisma.house.findMany({ orderBy: { name: "asc" } }),
    prisma.student.groupBy({ by: ["isBoarder"], where: { status: "ACTIVE" }, _count: true }),
  ])
  const boarders = totals.find((t) => t.isBoarder)?._count ?? 0
  const day = totals.find((t) => !t.isBoarder)?._count ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Every student across JSS I, JSS II and the Senior School."
        actions={
          <>
            <ExportLink href="/api/export/students">Download</ExportLink>
            {can(user.role, "students.import") ? (
              <Button asChild variant="outline">
                <Link href="/students/import">
                  <Upload /> Import CSV
                </Link>
              </Button>
            ) : null}
            {can(user.role, "students.manage") ? (
              <Button asChild variant="outline">
                <Link href="/students/id-cards">
                  <IdCard /> ID cards
                </Link>
              </Button>
            ) : null}
            {can(user.role, "students.manage") ? (
              <Button asChild>
                <Link href="/students/new">
                  <Plus /> Admit a student
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active students" value={boarders + day} />
        <Stat label="Boarders" value={boarders} tone="maroon" />
        <Stat label="Day students" value={day} tone="gold" />
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Name or admission no." />
        <UrlSelect name="class" placeholder="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <UrlSelect name="house" placeholder="All houses" options={houses.map((h) => ({ value: h.id, label: h.name }))} />
        <UrlSelect
          name="boarding"
          placeholder="Boarders & day"
          options={[
            { value: "boarder", label: "Boarders" },
            { value: "day", label: "Day students" },
          ]}
        />
        <UrlSelect
          name="status"
          options={["ACTIVE", "GRADUATED", "WITHDRAWN", "SUSPENDED"].map((s) => ({
            value: s === "ACTIVE" ? "" : s,
            label: labelize(s),
          }))}
        />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Admission no.</TH>
              <TH>Name</TH>
              <TH>Class</TH>
              <TH>House</TH>
              <TH>Boarding</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {students.length === 0 ? <EmptyRow colSpan={6}>No students match.</EmptyRow> : null}
            {students.map((s) => (
              <TR key={s.id}>
                <TD className="font-mono text-xs">{s.admissionNo}</TD>
                <TD>
                  <Link href={`/students/${s.id}`} className="font-medium text-secondary hover:underline">
                    {fullName(s)}
                  </Link>
                </TD>
                <TD>{s.classArm?.name ?? "—"}</TD>
                <TD>
                  {s.house ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.house.colour }} />
                      {s.house.name}
                    </span>
                  ) : (
                    "—"
                  )}
                </TD>
                <TD>{s.isBoarder ? "Boarder" : "Day"}</TD>
                <TD>
                  <StatusBadge status={s.status} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Pager page={page} count={count} pageSize={PAGE_SIZE} params={params} />
      </Card>
    </div>
  )
}
