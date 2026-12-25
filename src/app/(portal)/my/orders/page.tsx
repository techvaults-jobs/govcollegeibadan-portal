import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { paystackConfigured } from "@/lib/paystack"
import { formatDateTime, naira } from "@/lib/utils"
import { payOrderOnline, cancelOrder } from "@/app/actions/store"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { OrderItems } from "@/components/store/order-items"
import { Card } from "@/components/ui/card"
import { StatusBadge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "My Orders" }

export default async function MyOrdersPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  if (ids.length === 0) return <EmptyState title="No student linked" />
  const orders = await prisma.storeOrder.findMany({
    where: { studentId: { in: ids } },
    include: { student: true, items: { include: { product: true } } },
    orderBy: { createdAt: "desc" },
  })
  const online = paystackConfigured()
  return (
    <div className="space-y-6">
      <PageHeader title="My Orders" description="Store orders for your children. Collect them at the school store once they show Ready." />
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Order</TH>
              <TH>For</TH>
              <TH>Items</TH>
              <TH className="text-right">Total</TH>
              <TH>Status</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {orders.length === 0 ? <EmptyRow colSpan={6}>No orders yet.</EmptyRow> : null}
            {orders.map((o) => (
              <TR key={o.id}>
                <TD>
                  <p className="font-mono text-xs font-semibold">{o.number}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(o.createdAt)}</p>
                </TD>
                <TD>{o.student.firstName}</TD>
                <TD>
                  <OrderItems items={o.items} />
                </TD>
                <TD className="text-right font-semibold">{naira(o.totalKobo)}</TD>
                <TD>
                  <StatusBadge status={o.status} />
                </TD>
                <TD className="space-y-1 text-right">
                  {o.status === "PENDING_PAYMENT" && online ? (
                    <ActionForm action={payOrderOnline}>
                      <input type="hidden" name="orderId" value={o.id} />
                      <SubmitButton size="sm" pendingText="…">
                        Pay now
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                  {o.status === "PENDING_PAYMENT" ? (
                    <ActionForm action={cancelOrder} confirm="Cancel this order?">
                      <input type="hidden" name="orderId" value={o.id} />
                      <SubmitButton size="sm" variant="ghost" pendingText="…">
                        Cancel
                      </SubmitButton>
                    </ActionForm>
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
