import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getCurrentTerm } from "@/lib/terms"
import { fullName } from "@/lib/utils"
import { allocateBed } from "@/app/actions/hostel"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { UrlSelect, UrlSearch } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Houses & Beds" }

export default async function HostelPage({ searchParams }: { searchParams: Promise<{ house?: string; q?: string }> }) {
  const user = await requireCapability("hostel.view")
  const params = await searchParams
  const term = await getCurrentTerm()
  if (!term) return <EmptyState title="No current term" />
  const manage = can(user.role, "hostel.manage")

  const houses = await prisma.house.findMany({
    include: {
      houseMaster: { include: { user: true } },
      _count: { select: { students: { where: { isBoarder: true, status: "ACTIVE" } }, allocations: { where: { termId: term.id } } } },
    },
    orderBy: { founded: "asc" },
  })
  const house = houses.find((h) => h.id === params.house)
  const boarders = await prisma.student.findMany({
    where: {
      isBoarder: true,
      status: "ACTIVE",
      ...(house ? { houseId: house.id } : {}),
      ...(params.q
        ? {
            OR: [
              { lastName: { contains: params.q, mode: "insensitive" } },
              { firstName: { contains: params.q, mode: "insensitive" } },
              { admissionNo: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { classArm: true, house: true, hostelAllocations: { where: { termId: term.id } } },
    orderBy: [{ house: { name: "asc" } }, { lastName: "asc" }],
    take: 200,
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Houses & Beds" description="The five boarding houses and where each boarder sleeps this term." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {houses.map((h) => (
          <div key={h.id} className="surface-card overflow-hidden">
            <div className="h-2" style={{ backgroundColor: h.colour }} />
            <div className="p-4">
              <p className="font-heading text-lg font-bold text-navy">{h.name} House</p>
              <p className="text-xs italic text-muted-foreground">“{h.motto}”</p>
              <p className="mt-3 font-heading text-2xl font-bold" style={{ color: h.colour }}>
                {h._count.students}
                <span className="text-sm font-normal text-muted-foreground"> / {h.bedCapacity} beds</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {h._count.allocations} allocated ·{" "}
                {h.houseMaster ? `${h.houseMaster.title ?? ""} ${h.houseMaster.user.name}` : "No house master"}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Find a boarder" />
        <UrlSelect name="house" placeholder="All houses" options={houses.map((h) => ({ value: h.id, label: h.name }))} />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Boarder</TH>
              <TH>Class</TH>
              <TH>House · Room · Bed</TH>
            </TR>
          </THead>
          <TBody>
            {boarders.length === 0 ? <EmptyRow colSpan={3}>No boarders match.</EmptyRow> : null}
            {boarders.map((s) => {
              const alloc = s.hostelAllocations[0]
              return (
                <TR key={s.id}>
                  <TD>
                    <p className="font-medium">{fullName(s)}</p>
                    <p className="text-xs text-muted-foreground">{s.admissionNo}</p>
                  </TD>
                  <TD>{s.classArm?.name}</TD>
                  <TD>
                    {manage ? (
                      <ActionForm action={allocateBed} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="studentId" value={s.id} />
                        <input type="hidden" name="termId" value={term.id} />
                        <Select
                          name="houseId"
                          defaultValue={alloc?.houseId ?? s.houseId ?? houses[0]?.id}
                          className="h-8 w-28"
                          aria-label="House"
                        >
                          {houses.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}
                            </option>
                          ))}
                        </Select>
                        <Input name="room" defaultValue={alloc?.room ?? ""} placeholder="Room" className="h-8 w-20" aria-label="Room" />
                        <Input name="bed" defaultValue={alloc?.bed ?? ""} placeholder="Bed" className="h-8 w-16" aria-label="Bed" />
                        <SubmitButton size="sm" variant="outline" pendingText="…">
                          Save
                        </SubmitButton>
                      </ActionForm>
                    ) : (
                      <span>
                        {s.house?.name ?? "—"} {alloc?.room ? `· Room ${alloc.room}` : ""} {alloc?.bed ? `· Bed ${alloc.bed}` : ""}
                      </span>
                    )}
                  </TD>
                </TR>
              )
            })}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}
