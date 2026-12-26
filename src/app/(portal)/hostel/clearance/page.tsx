import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm } from "@/lib/terms"
import { fullName } from "@/lib/utils"
import { PageHeader, EmptyState, Stat } from "@/components/layout/page-header"
import { UrlSelect, UrlSearch } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Resumption Check" }

export default async function ClearancePage({ searchParams }: { searchParams: Promise<{ house?: string; q?: string; state?: string }> }) {
  const user = await requireCapability("hostel.view")
  const manage = can(user.role, "hostel.manage")
  const params = await searchParams
  const term = await getCurrentTerm()
  if (!term) return <EmptyState title="No current term" />

  const [houses, itemCount, boarders] = await Promise.all([
    prisma.house.findMany({ orderBy: { name: "asc" } }),
    prisma.checklistItem.count({ where: { isActive: true } }),
    prisma.student.findMany({
      where: {
        isBoarder: true,
        status: "ACTIVE",
        ...(params.house ? { houseId: params.house } : {}),
        ...(params.q
          ? {
              OR: [{ lastName: { contains: params.q, mode: "insensitive" } }, { admissionNo: { contains: params.q, mode: "insensitive" } }],
            }
          : {}),
      },
      include: {
        classArm: true,
        house: true,
        invoices: { where: { termId: term.id }, include: { lines: { where: { category: "HOSTEL" } } } },
        _count: { select: { checklistTicks: { where: { termId: term.id, item: { isActive: true } } } } },
      },
      orderBy: [{ house: { name: "asc" } }, { lastName: "asc" }],
    }),
  ])

  // Same rule as lib/invoices.hostelFeePaid, worked out in bulk for the list.
  const rows = boarders.map((s) => {
    const inv = s.invoices[0]
    const hostelDue = inv?.lines.reduce((sum, l) => sum + l.amountKobo, 0) ?? 0
    const paid = !!inv && inv.status !== "CANCELLED" && (inv.status === "PAID" || (inv.lines.length > 0 && inv.paidKobo >= hostelDue))
    const ticked = s._count.checklistTicks
    const state = !paid ? "unpaid" : ticked >= itemCount ? "cleared" : ticked > 0 ? "partial" : "waiting"
    return { s, paid, ticked, state }
  })
  const shown = params.state ? rows.filter((r) => r.state === params.state) : rows
  const count = (state: string) => rows.filter((r) => r.state === state).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resumption Check"
        description="At resumption, tick each item a boarder brought. Boarders whose hostel fee is not paid are sent to the bursary first."
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Cleared" value={count("cleared")} tone="green" />
        <Stat label="Partly checked" value={count("partial")} tone="gold" />
        <Stat label="Paid, not checked" value={count("waiting")} />
        <Stat label="Hostel fee unpaid" value={count("unpaid")} tone="maroon" />
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Name or admission no." />
        <UrlSelect name="house" placeholder="All houses" options={houses.map((h) => ({ value: h.id, label: h.name }))} />
        <UrlSelect
          name="state"
          placeholder="Any state"
          options={[
            { value: "cleared", label: "Cleared" },
            { value: "partial", label: "Partly checked" },
            { value: "waiting", label: "Paid, not checked" },
            { value: "unpaid", label: "Hostel fee unpaid" },
          ]}
        />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Boarder</TH>
              <TH>House</TH>
              <TH>Hostel fee</TH>
              <TH>Items</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {shown.length === 0 ? <EmptyRow colSpan={5}>No boarders match.</EmptyRow> : null}
            {shown.map(({ s, paid, ticked, state }) => (
              <TR key={s.id}>
                <TD>
                  <p className="font-medium">{fullName(s)}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.admissionNo} · {s.classArm?.name}
                  </p>
                </TD>
                <TD>{s.house?.name}</TD>
                <TD>{paid ? <Badge variant="success">Paid</Badge> : <Badge variant="danger">Not paid</Badge>}</TD>
                <TD>
                  <span className={state === "cleared" ? "font-semibold text-emerald-700" : ""}>
                    {ticked} / {itemCount}
                  </span>
                </TD>
                <TD className="text-right">
                  {paid && manage ? (
                    <Link href={`/hostel/clearance/${s.id}`} className="text-sm font-semibold text-secondary hover:underline">
                      {state === "cleared" ? "View" : "Check items"}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">{paid ? "" : "Bursary first"}</span>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}
