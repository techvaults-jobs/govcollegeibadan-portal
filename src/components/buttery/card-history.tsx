import { formatDateTime, naira } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

type Txn = { id: string; type: string; amountKobo: number; balanceAfterKobo: number; description: string; createdAt: Date }

export function CardHistory({ txns }: { txns: Txn[] }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>When</TH>
          <TH>What</TH>
          <TH className="text-right">Amount</TH>
          <TH className="text-right">Balance</TH>
        </TR>
      </THead>
      <TBody>
        {txns.length === 0 ? <EmptyRow colSpan={4}>No activity yet.</EmptyRow> : null}
        {txns.map((t) => (
          <TR key={t.id}>
            <TD className="whitespace-nowrap text-sm">{formatDateTime(t.createdAt)}</TD>
            <TD className="text-sm">
              <Badge variant={t.type === "PURCHASE" ? "maroon" : t.type === "TOPUP" ? "success" : "gold"} className="mr-2">
                {t.type.toLowerCase()}
              </Badge>
              {t.description}
            </TD>
            <TD className={`text-right font-semibold ${t.amountKobo < 0 ? "text-maroon" : "text-emerald-700"}`}>
              {t.amountKobo < 0 ? "−" : "+"}
              {naira(Math.abs(t.amountKobo))}
            </TD>
            <TD className="text-right">{naira(t.balanceAfterKobo)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  )
}
