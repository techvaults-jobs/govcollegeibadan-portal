import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDateTime, fullName, naira, startOfLagosDay } from "@/lib/utils"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { Till } from "@/components/buttery/till"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Buttery Till" }

export default async function ButteryPage() {
  const user = await requireCapability("buttery.sell")
  const today = startOfLagosDay()
  const [items, sales, mine] = await Promise.all([
    prisma.butteryItem.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.walletTransaction.findMany({
      where: { type: "PURCHASE", createdAt: { gte: today } },
      include: { wallet: { include: { student: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.walletTransaction.aggregate({
      where: { type: "PURCHASE", createdAt: { gte: today }, operatorId: user.id },
      _sum: { amountKobo: true },
      _count: true,
    }),
  ])
  return (
    <div className="space-y-6">
      <PageHeader title="Buttery Till" description="Cashless sales on the student's buttery card. The student types their own PIN." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat label="My sales today" value={naira(-(mine._sum.amountKobo ?? 0))} hint={`${mine._count} sales`} tone="maroon" />
        <Stat label="Items on sale" value={items.length} tone="gold" />
      </div>
      <Till items={items.map((i) => ({ id: i.id, name: i.name, priceKobo: i.priceKobo, stock: i.stock, category: i.category }))} />
      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s sales</CardTitle>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Time</TH>
              <TH>Student</TH>
              <TH>Items</TH>
              <TH className="text-right">Amount</TH>
            </TR>
          </THead>
          <TBody>
            {sales.length === 0 ? <EmptyRow colSpan={4}>No sales yet today.</EmptyRow> : null}
            {sales.map((s) => (
              <TR key={s.id}>
                <TD className="whitespace-nowrap text-sm">{formatDateTime(s.createdAt)}</TD>
                <TD>{fullName(s.wallet.student)}</TD>
                <TD className="text-sm">{s.description}</TD>
                <TD className="text-right font-semibold">{naira(-s.amountKobo)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}
