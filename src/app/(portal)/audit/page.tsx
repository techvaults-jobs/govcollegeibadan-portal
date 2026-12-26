import type { Metadata } from "next"
import type { AuditAction, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDateTime, labelize } from "@/lib/utils"
import { PageHeader } from "@/components/layout/page-header"
import { UrlSelect, UrlSearch } from "@/components/forms/url-filters"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Pager } from "@/components/ui/pager"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Audit Trail" }

const ACTIONS: AuditAction[] = ["LOGIN", "LOGOUT", "CREATE", "UPDATE", "DELETE", "PAYMENT", "PUBLISH", "DENIED", "EXPORT"]
const PAGE_SIZE = 100

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; q?: string; failed?: string; page?: string }>
}) {
  await requireCapability("audit.view")
  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const where: Prisma.AuditLogWhereInput = {
    ...(ACTIONS.includes(params.action as AuditAction) ? { action: params.action as AuditAction } : {}),
    ...(params.failed ? { success: false } : {}),
    ...(params.q
      ? {
          OR: [
            { entityId: { contains: params.q, mode: "insensitive" } },
            { entityType: { contains: params.q, mode: "insensitive" } },
            { user: { name: { contains: params.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  }
  const [rows, count] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { user: true },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.auditLog.count({ where }),
  ])
  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Trail"
        description="Who did what, and when: every sign-in, payment, change to fees, results and access, and every refused attempt."
      />
      <div className="flex flex-wrap gap-2">
        <UrlSearch placeholder="Person, record or reference" />
        <UrlSelect name="action" placeholder="Any action" options={ACTIONS.map((a) => ({ value: a, label: labelize(a) }))} />
        <UrlSelect name="failed" placeholder="All outcomes" options={[{ value: "1", label: "Failed or refused only" }]} />
      </div>
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>When</TH>
              <TH>Who</TH>
              <TH>Action</TH>
              <TH>Record</TH>
              <TH>Detail</TH>
              <TH>Address</TH>
            </TR>
          </THead>
          <TBody>
            {rows.length === 0 ? <EmptyRow colSpan={6}>Nothing recorded.</EmptyRow> : null}
            {rows.map((r) => (
              <TR key={r.id} className={r.success ? "" : "bg-red-50/60"}>
                <TD className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</TD>
                <TD className="text-sm">{r.user?.name ?? <span className="text-muted-foreground">—</span>}</TD>
                <TD>
                  <Badge variant={r.success ? (r.action === "PAYMENT" ? "success" : "muted") : "danger"}>{r.action.toLowerCase()}</Badge>
                </TD>
                <TD className="text-xs">
                  {r.entityType}
                  {r.entityId ? <span className="block font-mono text-muted-foreground">{r.entityId}</span> : null}
                </TD>
                <TD className="max-w-xs truncate font-mono text-xs text-muted-foreground" title={r.detail ?? ""}>
                  {r.detail}
                </TD>
                <TD className="font-mono text-xs text-muted-foreground">{r.ipAddress}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Pager page={page} count={count} pageSize={PAGE_SIZE} params={params} />
      </Card>
    </div>
  )
}
