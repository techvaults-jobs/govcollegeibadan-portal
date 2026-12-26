import Link from "next/link"
import {
  AlertTriangle,
  BookOpen,
  BedDouble,
  DoorOpen,
  HeartPulse,
  UserCheck,
  PackageCheck,
  ShoppingCart,
  Snowflake,
  TrendingUp,
  Wallet,
} from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getCurrentTerm } from "@/lib/terms"
import { formatDate, formatDateTime, fullName, lagosToday, naira, now, schoolDay, startOfLagosDay } from "@/lib/utils"
import { OUTCOME_LABELS } from "@/lib/options"
import { Stat } from "@/components/layout/page-header"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

/** Below this many left, an item is flagged to reorder. */
const LOW_STOCK = 10

/** Figures across the top; the day's work on the left; news and dates on the right (below on phones). */
function Layout({ stats, main, aside }: { stats: React.ReactNode; main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{stats}</div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">{main}</div>
        <div className="space-y-6">{aside}</div>
      </div>
    </>
  )
}

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="link" size="sm">
      <Link href={href}>{children}</Link>
    </Button>
  )
}

export async function StoreDashboard({ aside }: { aside: React.ReactNode }) {
  const weekAgo = new Date(startOfLagosDay().getTime() - 6 * 86_400_000) // today and the six days before
  const [toPack, ready, low, week, orders] = await Promise.all([
    prisma.storeOrder.count({ where: { status: "PAID" } }),
    prisma.storeOrder.count({ where: { status: "READY" } }),
    prisma.product.findMany({ where: { isActive: true, stock: { lte: LOW_STOCK } }, orderBy: { stock: "asc" }, take: 8 }),
    prisma.payment.aggregate({
      where: { status: "SUCCESS", purpose: "STORE_ORDER", paidAt: { gte: weekAgo } },
      _sum: { amountKobo: true },
      _count: true,
    }),
    prisma.storeOrder.findMany({
      where: { status: "PAID" },
      include: { student: { include: { classArm: true } }, items: { include: { product: true } } },
      orderBy: { updatedAt: "asc" },
      take: 8,
    }),
  ])
  return (
    <Layout
      stats={
        <>
          <Stat label="Orders to pack" value={toPack} tone="maroon" icon={<ShoppingCart className="h-5 w-5" />} />
          <Stat label="Ready for collection" value={ready} tone="gold" icon={<PackageCheck className="h-5 w-5" />} />
          <Stat label="Low on stock" value={low.length} hint={`${LOW_STOCK} or fewer left`} icon={<AlertTriangle className="h-5 w-5" />} />
          <Stat
            label="Sales this week"
            value={naira(week._sum.amountKobo)}
            hint={`${week._count} orders paid`}
            tone="green"
            icon={<TrendingUp className="h-5 w-5" />}
          />
        </>
      }
      main={
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Paid orders to pack</CardTitle>
              <CardLink href="/store/orders">All orders</CardLink>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Order</TH>
                  <TH>Student</TH>
                  <TH>Items</TH>
                </TR>
              </THead>
              <TBody>
                {orders.length === 0 ? <EmptyRow colSpan={3}>Nothing waiting to be packed.</EmptyRow> : null}
                {orders.map((o) => (
                  <TR key={o.id}>
                    <TD className="font-mono text-xs font-semibold">{o.number}</TD>
                    <TD>
                      {fullName(o.student)}
                      <span className="block text-xs text-muted-foreground">{o.student.classArm?.name}</span>
                    </TD>
                    <TD className="text-sm">
                      {o.items.map((i) => `${i.quantity} × ${i.product.name}${i.size ? ` (${i.size})` : ""}`).join(", ")}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <LowStock title="Store items to reorder" href="/store/products" items={low} />
        </>
      }
      aside={aside}
    />
  )
}

export async function ButteryDashboard({ aside }: { aside: React.ReactNode }) {
  const today = startOfLagosDay()
  const [sales, frozen, low, purchases] = await Promise.all([
    prisma.walletTransaction.aggregate({
      where: { type: "PURCHASE", createdAt: { gte: today } },
      _sum: { amountKobo: true },
      _count: true,
    }),
    prisma.wallet.count({ where: { isFrozen: true } }),
    prisma.butteryItem.findMany({ where: { isActive: true, stock: { lte: LOW_STOCK } }, orderBy: { stock: "asc" }, take: 8 }),
    prisma.walletTransaction.findMany({ where: { type: "PURCHASE", createdAt: { gte: today } }, select: { items: true } }),
  ])
  // What sold today, from the item lines kept on each sale.
  const sold = new Map<string, { qty: number; kobo: number }>()
  for (const p of purchases) {
    for (const line of (p.items ?? []) as { name: string; qty: number; unitKobo: number }[]) {
      const row = sold.get(line.name) ?? { qty: 0, kobo: 0 }
      sold.set(line.name, { qty: row.qty + line.qty, kobo: row.kobo + line.qty * line.unitKobo })
    }
  }
  const top = [...sold.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 8)
  return (
    <Layout
      stats={
        <>
          <Stat
            label="Sales today"
            value={naira(-(sales._sum.amountKobo ?? 0))}
            hint={`${sales._count} sales`}
            tone="green"
            icon={<Wallet className="h-5 w-5" />}
          />
          <Stat label="Items sold today" value={[...sold.values()].reduce((n, r) => n + r.qty, 0)} tone="gold" />
          <Stat
            label="Frozen cards"
            value={frozen}
            hint="Wrong PINs or reported lost"
            tone="maroon"
            icon={<Snowflake className="h-5 w-5" />}
          />
          <Stat label="Low on stock" value={low.length} hint={`${LOW_STOCK} or fewer left`} icon={<AlertTriangle className="h-5 w-5" />} />
        </>
      }
      main={
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Selling today</CardTitle>
              <CardLink href="/buttery">Open the till</CardLink>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Item</TH>
                  <TH className="text-right">Sold</TH>
                  <TH className="text-right">Takings</TH>
                </TR>
              </THead>
              <TBody>
                {top.length === 0 ? <EmptyRow colSpan={3}>No sales yet today.</EmptyRow> : null}
                {top.map(([name, row]) => (
                  <TR key={name}>
                    <TD className="font-medium">{name}</TD>
                    <TD className="text-right">{row.qty}</TD>
                    <TD className="text-right font-semibold">{naira(row.kobo)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <LowStock title="Buttery items to restock" href="/buttery/items" items={low} />
        </>
      }
      aside={aside}
    />
  )
}

export async function BoardingDashboard({ aside, staffId }: { aside: React.ReactNode; staffId: string | null }) {
  const term = await getCurrentTerm()
  const houses = staffId ? await prisma.house.findMany({ where: { houseMasterId: staffId } }) : []
  // A house master sees their own house; with no house assigned, every boarder.
  const inHouses = houses.length ? { houseId: { in: houses.map((h) => h.id) } } : {}
  const [boarders, allocated, unallocated] = await Promise.all([
    prisma.student.count({ where: { status: "ACTIVE", isBoarder: true, ...inHouses } }),
    term ? prisma.hostelAllocation.count({ where: { termId: term.id, student: { status: "ACTIVE", isBoarder: true, ...inHouses } } }) : 0,
    term
      ? prisma.student.findMany({
          where: { status: "ACTIVE", isBoarder: true, ...inHouses, hostelAllocations: { none: { termId: term.id } } },
          include: { classArm: true, house: true },
          orderBy: [{ lastName: "asc" }],
          take: 10,
        })
      : [],
  ])
  return (
    <Layout
      stats={
        <>
          <Stat
            label={houses.length ? `Boarders in ${houses.map((h) => h.name).join(" & ")}` : "Boarders"}
            value={boarders}
            tone="maroon"
            icon={<BedDouble className="h-5 w-5" />}
          />
          <Stat label="With a bed this term" value={allocated} tone="green" />
          <Stat label="Still to allocate" value={Math.max(0, boarders - allocated)} tone="gold" />
        </>
      }
      main={
        <>
          <ExeatSummary houseIds={houses.map((h) => h.id)} />
          <InSickBay houseIds={houses.map((h) => h.id)} />
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Boarders without a bed this term</CardTitle>
              <CardLink href="/hostel">Houses &amp; beds</CardLink>
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Class</TH>
                  <TH>House</TH>
                </TR>
              </THead>
              <TBody>
                {unallocated.length === 0 ? <EmptyRow colSpan={3}>Every boarder has a bed this term.</EmptyRow> : null}
                {unallocated.map((s) => (
                  <TR key={s.id}>
                    <TD className="font-medium">{fullName(s)}</TD>
                    <TD>{s.classArm?.name ?? "—"}</TD>
                    <TD>{s.house?.name ?? "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      }
      aside={aside}
    />
  )
}

function LowStock({ title, href, items }: { title: string; href: string; items: { id: string; name: string; stock: number }[] }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        <CardLink href={href}>Manage stock</CardLink>
      </CardHeader>
      <ul className="divide-y border-t">
        {items.length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted-foreground">Everything is well stocked.</li> : null}
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between px-4 py-2.5 text-sm sm:px-5">
            <span>{i.name}</span>
            <Badge variant={i.stock <= 0 ? "danger" : "warning"}>{i.stock <= 0 ? "Out of stock" : `${i.stock} left`}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Students in the sick bay or at hospital right now, optionally only some houses. */
async function InSickBay({ houseIds }: { houseIds?: string[] }) {
  const open = await prisma.sickBayVisit.findMany({
    where: { dischargedAt: null, ...(houseIds?.length ? { student: { houseId: { in: houseIds } } } : {}) },
    include: { student: { include: { classArm: true } } },
    orderBy: { seenAt: "asc" },
  })
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>In the sick bay now</CardTitle>
        <CardLink href="/sick-bay">Sick bay</CardLink>
      </CardHeader>
      <ul className="divide-y border-t">
        {open.length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted-foreground">No one is in the sick bay.</li> : null}
        {open.map((v) => (
          <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
            <span className="min-w-0">
              <span className="block truncate font-medium">{fullName(v.student)}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {v.student.classArm?.name} · {v.complaint}
              </span>
            </span>
            <Badge variant={v.outcome === "REFERRED_TO_HOSPITAL" ? "danger" : "warning"}>{OUTCOME_LABELS[v.outcome]}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export async function NurseDashboard({ aside }: { aside: React.ReactNode }) {
  const today = startOfLagosDay()
  const [todayVisits, resting, hospital, recent] = await Promise.all([
    prisma.sickBayVisit.count({ where: { seenAt: { gte: today } } }),
    prisma.sickBayVisit.count({ where: { dischargedAt: null, outcome: "RESTING_IN_SICK_BAY" } }),
    prisma.sickBayVisit.count({ where: { dischargedAt: null, outcome: "REFERRED_TO_HOSPITAL" } }),
    prisma.sickBayVisit.findMany({ where: { seenAt: { gte: today } }, include: { student: true }, orderBy: { seenAt: "desc" }, take: 10 }),
  ])
  return (
    <Layout
      stats={
        <>
          <Stat label="Visits today" value={todayVisits} icon={<HeartPulse className="h-5 w-5" />} />
          <Stat label="Resting in the sick bay" value={resting} tone="gold" />
          <Stat label="At hospital" value={hospital} tone="maroon" />
        </>
      }
      main={
        <>
          <InSickBay />
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Seen today</CardTitle>
              <CardLink href="/sick-bay">Record a visit</CardLink>
            </CardHeader>
            <ul className="divide-y border-t">
              {recent.length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted-foreground">No visits yet today.</li> : null}
              {recent.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{fullName(v.student)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{v.complaint}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(v.seenAt).split(", ").pop()}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      }
      aside={aside}
    />
  )
}

/** Exeats needing the house master: requests to decide, and boarders out (late ones first). */
async function ExeatSummary({ houseIds }: { houseIds: string[] }) {
  const inHouses = houseIds.length ? { student: { houseId: { in: houseIds } } } : {}
  const [waiting, out] = await Promise.all([
    prisma.exeat.count({ where: { status: "REQUESTED", ...inHouses } }),
    prisma.exeat.findMany({ where: { status: "OUT", ...inHouses }, include: { student: true }, orderBy: { returnBy: "asc" } }),
  ])
  const at = now()
  const late = out.filter((e) => e.returnBy < at)
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Exeats</CardTitle>
        <CardLink href="/exeats">Manage exeats</CardLink>
      </CardHeader>
      <div className="grid grid-cols-3 divide-x border-t text-center">
        <div className="py-3">
          <p className="font-heading text-2xl font-bold text-gold-700">{waiting}</p>
          <p className="text-xs text-muted-foreground">to approve</p>
        </div>
        <div className="py-3">
          <p className="font-heading text-2xl font-bold text-navy">{out.length}</p>
          <p className="text-xs text-muted-foreground">out now</p>
        </div>
        <div className="py-3">
          <p className="font-heading text-2xl font-bold text-maroon">{late.length}</p>
          <p className="text-xs text-muted-foreground">late back</p>
        </div>
      </div>
      {late.length ? (
        <ul className="divide-y border-t">
          {late.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
              <span className="font-medium">{fullName(e.student)}</span>
              <span className="text-xs text-maroon">due {formatDateTime(e.returnBy)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  )
}

export async function SecurityDashboard({ aside }: { aside: React.ReactNode }) {
  const today = startOfLagosDay()
  const tomorrow = new Date(today.getTime() + 86_400_000)
  const at = now()
  const [onSite, visitorsToday, leaving, out] = await Promise.all([
    prisma.visitor.findMany({ where: { signedOutAt: null }, orderBy: { signedInAt: "asc" }, take: 10 }),
    prisma.visitor.count({ where: { signedInAt: { gte: today } } }),
    prisma.exeat.findMany({
      where: { status: "APPROVED", leaveAt: { lt: tomorrow } },
      include: { student: { include: { classArm: true } } },
      orderBy: { leaveAt: "asc" },
    }),
    prisma.exeat.findMany({ where: { status: "OUT" }, include: { student: true }, orderBy: { returnBy: "asc" } }),
  ])
  const late = out.filter((e) => e.returnBy < at)
  return (
    <Layout
      stats={
        <>
          <Stat label="Visitors on site" value={onSite.length} tone="gold" icon={<UserCheck className="h-5 w-5" />} />
          <Stat label="Visitors today" value={visitorsToday} />
          <Stat label="Leaving on exeat today" value={leaving.length} icon={<DoorOpen className="h-5 w-5" />} />
          <Stat label="Late back" value={late.length} hint={`${out.length} out on exeat`} tone="maroon" />
        </>
      }
      main={
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Leaving on exeat today</CardTitle>
              <CardLink href="/exeats">Check out</CardLink>
            </CardHeader>
            <ul className="divide-y border-t">
              {leaving.length === 0 ? (
                <li className="px-5 py-6 text-center text-sm text-muted-foreground">No approved exeats today.</li>
              ) : null}
              {leaving.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{fullName(e.student)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {e.student.classArm?.name} · collected by {e.collectorName}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.leaveAt).split(", ").pop()}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Visitors on site</CardTitle>
              <CardLink href="/visitors">Visitors&apos; book</CardLink>
            </CardHeader>
            <ul className="divide-y border-t">
              {onSite.length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted-foreground">No visitors on site.</li> : null}
              {onSite.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{v.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {v.purpose} · {v.toSee}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(v.signedInAt).split(", ").pop()}</span>
                </li>
              ))}
            </ul>
          </Card>
          {late.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Late back from exeat</CardTitle>
              </CardHeader>
              <ul className="divide-y border-t">
                {late.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                    <span className="font-medium">{fullName(e.student)}</span>
                    <span className="text-xs text-maroon">due {formatDateTime(e.returnBy)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      }
      aside={aside}
    />
  )
}

export async function LibraryDashboard({ aside }: { aside: React.ReactNode }) {
  const today = schoolDay(lagosToday())!
  const weekAhead = new Date(today.getTime() + 7 * 86_400_000)
  const [titles, out, overdue, dueSoon] = await Promise.all([
    prisma.book.count({ where: { isActive: true } }),
    prisma.bookLoan.count({ where: { returnedAt: null } }),
    prisma.bookLoan.findMany({
      where: { returnedAt: null, dueOn: { lt: today } },
      include: { book: true, student: { include: { classArm: true } } },
      orderBy: { dueOn: "asc" },
      take: 10,
    }),
    prisma.bookLoan.count({ where: { returnedAt: null, dueOn: { gte: today, lte: weekAhead } } }),
  ])
  return (
    <Layout
      stats={
        <>
          <Stat label="Titles" value={titles} icon={<BookOpen className="h-5 w-5" />} />
          <Stat label="Out on loan" value={out} tone="gold" />
          <Stat label="Due in 7 days" value={dueSoon} />
          <Stat label="Overdue" value={overdue.length} tone="maroon" />
        </>
      }
      main={
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Overdue books</CardTitle>
            <CardLink href="/library">Loans</CardLink>
          </CardHeader>
          <ul className="divide-y border-t">
            {overdue.length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted-foreground">Nothing overdue.</li> : null}
            {overdue.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{l.book.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {fullName(l.student)} · {l.student.classArm?.name}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-maroon">due {formatDate(l.dueOn)}</span>
              </li>
            ))}
          </ul>
        </Card>
      }
      aside={aside}
    />
  )
}
