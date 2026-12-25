import type { Metadata } from "next"
import type { OrderStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDateTime, fullName, naira } from "@/lib/utils"
import { advanceOrder, recordOrderPayment, cancelOrder } from "@/app/actions/store"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { UrlSelect, UrlSearch } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { OrderItems } from "@/components/store/order-items"
import { Card } from "@/components/ui/card"
import { Select } from "@/components/ui/input"
import { StatusBadge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Store Orders" }

const STATUSES: OrderStatus[] = ["PENDING_PAYMENT", "PAID", "READY", "COLLECTED", "CANCELLED"]

export default async function StoreOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const user = await requireCapability("store.view")
  const params = await searchParams
  const manage = can(user.role, "store.manage")
  const canTakeMoney = manage || can(user.role, "payments.record")
  const status = STATUSES.includes(params.status as OrderStatus) ? (params.status as OrderStatus) : undefined

  const [orders, counts] = await Promise.all([
    prisma.storeOrder.findMany({
      where: {
        ...(status ? { status } : { status: { in: ["PAID", "READY", "PENDING_PAYMENT"] } }),
        ...(params.q
          ? {
              OR: [
                { number: { contains: params.q, mode: "insensitive" } },
                { student: { lastName: { contains: params.q, mode: "insensitive" } } },
                { student: { admissionNo: { contains: params.q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      include: { student: { include: { classArm: true } }, items: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.storeOrder.groupBy({ by: ["status"], _count: true }),
  ])
  const count = (s: OrderStatus) => counts.find((c) => c.status === s)?._count ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Store Orders"
        description="Pack paid orders, mark them ready, and hand them over. Unpaid orders can be paid in cash or POS here."
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Awaiting payment" value={count("PENDING_PAYMENT")} />
        <Stat label="Paid, to pack" value={count("PAID")} tone="gold" />
        <Stat label="Ready for collection" value={count("READY")} tone="maroon" />
        <Stat label="Collected" value={count("COLLECTED")} tone="green" />
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Order no., surname, admission no." />
        <UrlSelect
          name="status"
          placeholder="Open orders"
          options={STATUSES.map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase() }))}
        />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Order</TH>
              <TH>Student</TH>
              <TH>Items</TH>
              <TH className="text-right">Total</TH>
              <TH>Status</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {orders.length === 0 ? <EmptyRow colSpan={6}>No orders.</EmptyRow> : null}
            {orders.map((o) => (
              <TR key={o.id}>
                <TD>
                  <p className="font-mono text-xs font-semibold">{o.number}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(o.createdAt)}</p>
                </TD>
                <TD>
                  <p className="font-medium">{fullName(o.student)}</p>
                  <p className="text-xs text-muted-foreground">{o.student.classArm?.name}</p>
                </TD>
                <TD>
                  <OrderItems items={o.items} />
                </TD>
                <TD className="text-right font-semibold">{naira(o.totalKobo)}</TD>
                <TD>
                  <StatusBadge status={o.status} />
                </TD>
                <TD className="text-right">
                  {manage && o.status === "PAID" ? <Advance id={o.id} to="READY" label="Mark ready" /> : null}
                  {manage && o.status === "READY" ? <Advance id={o.id} to="COLLECTED" label="Handed over" /> : null}
                  {canTakeMoney && o.status === "PENDING_PAYMENT" ? (
                    <div className="flex flex-col items-end gap-1">
                      <ActionForm action={recordOrderPayment} className="flex gap-1">
                        <input type="hidden" name="orderId" value={o.id} />
                        <Select name="channel" className="h-8 w-24" aria-label="Channel">
                          <option value="CASH">Cash</option>
                          <option value="POS">POS</option>
                          <option value="BANK_TRANSFER">Transfer</option>
                        </Select>
                        <SubmitButton size="sm" pendingText="…">
                          Paid
                        </SubmitButton>
                      </ActionForm>
                      {manage ? (
                        <ActionForm action={cancelOrder} confirm="Cancel this unpaid order?">
                          <input type="hidden" name="orderId" value={o.id} />
                          <SubmitButton size="sm" variant="ghost" pendingText="…">
                            Cancel
                          </SubmitButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  )
}

function Advance({ id, to, label }: { id: string; to: "READY" | "COLLECTED"; label: string }) {
  return (
    <ActionForm action={advanceOrder}>
      <input type="hidden" name="orderId" value={id} />
      <input type="hidden" name="to" value={to} />
      <SubmitButton size="sm" variant="secondary" pendingText="…">
        {label}
      </SubmitButton>
    </ActionForm>
  )
}
