import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { redirect } from "next/navigation"
import { fullName, naira } from "@/lib/utils"
import { formatCard } from "@/lib/wallet"
import { issueCard } from "@/app/actions/buttery"
import { PageHeader, Stat } from "@/components/layout/page-header"
import { UrlSearch } from "@/components/forms/url-filters"
import { ActionDialog } from "@/components/forms/action-dialog"
import { Card } from "@/components/ui/card"
import { CreditCard, Plus } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Combobox } from "@/components/ui/combobox"

export const metadata: Metadata = { title: "Buttery Cards" }

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ q?: string; issue?: string }> }) {
  const user = await requireUser()
  if (!can(user.role, "buttery.manage") && !can(user.role, "buttery.sell")) redirect("/dashboard?denied=1")
  const manage = can(user.role, "buttery.manage")
  const { q, issue } = await searchParams

  const [wallets, totals, uncarded] = await Promise.all([
    prisma.wallet.findMany({
      where: q
        ? {
            OR: [
              { cardNumber: { contains: q.replace(/\s/g, "") } },
              { student: { lastName: { contains: q, mode: "insensitive" } } },
              { student: { admissionNo: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {},
      include: { student: { include: { classArm: true } } },
      orderBy: { student: { lastName: "asc" } },
      take: 200,
    }),
    prisma.wallet.aggregate({ _sum: { balanceKobo: true }, _count: true }),
    manage
      ? prisma.student.findMany({
          where: { status: "ACTIVE", isBoarder: true, wallet: null },
          orderBy: { lastName: "asc" },
          select: { id: true, firstName: true, lastName: true, admissionNo: true },
        })
      : [],
  ])
  const frozen = await prisma.wallet.count({ where: { isFrozen: true } })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buttery Cards"
        description="Every student card, its balance and status. The total balance is money held for students and must match the buttery account."
        actions={
          manage ? (
            uncarded.length ? (
              <ActionDialog
                action={issueCard}
                trigger={
                  <>
                    <Plus /> Issue a card
                  </>
                }
                triggerVariant="default"
                triggerSize="default"
                defaultOpen={Boolean(issue && uncarded.some((s) => s.id === issue))}
                icon={<CreditCard />}
                title="Issue a buttery card"
                description={`${uncarded.length} boarder${uncarded.length === 1 ? "" : "s"} without a card. The card number is made for you; give the student their starting PIN in person.`}
                submitLabel="Issue card"
              >
                <Field label="Boarder" htmlFor="studentId">
                  <Combobox
                    id="studentId"
                    name="studentId"
                    required
                    defaultValue={uncarded.some((s) => s.id === issue) ? issue : undefined}
                    placeholder="Type a name or admission number"
                    options={uncarded.map((s) => ({ value: s.id, label: `${s.lastName} ${s.firstName}`, hint: s.admissionNo }))}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Starting PIN" htmlFor="pin" hint="Four digits. The parent or student can change it.">
                    <Input id="pin" name="pin" inputMode="numeric" maxLength={4} pattern="\d{4}" required autoComplete="off" />
                  </Field>
                  <Field label="Daily limit (₦, optional)" htmlFor="dailyLimit">
                    <Input id="dailyLimit" name="dailyLimit" inputMode="decimal" placeholder="3000" />
                  </Field>
                </div>
              </ActionDialog>
            ) : (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
                Every boarder has a card
              </span>
            )
          ) : undefined
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Cards issued" value={totals._count} />
        {manage ? <Stat label="Held on cards" value={naira(totals._sum.balanceKobo ?? 0)} tone="gold" /> : null}
        <Stat label="Frozen" value={frozen} tone="maroon" />
      </div>
      <div>
        <div className="space-y-3">
          <UrlSearch placeholder="Card no., surname, admission no." />
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Card</TH>
                  <TH>Student</TH>
                  {manage ? <TH className="text-right">Balance</TH> : null}
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {wallets.length === 0 ? <EmptyRow colSpan={4}>No cards match.</EmptyRow> : null}
                {wallets.map((w) => (
                  <TR key={w.id}>
                    <TD>
                      {manage ? (
                        <Link href={`/buttery/cards/${w.id}`} className="font-mono text-sm font-semibold text-secondary hover:underline">
                          {formatCard(w.cardNumber)}
                        </Link>
                      ) : (
                        <span className="font-mono text-sm">{formatCard(w.cardNumber)}</span>
                      )}
                    </TD>
                    <TD>
                      <p className="font-medium">{fullName(w.student)}</p>
                      <p className="text-xs text-muted-foreground">
                        {w.student.admissionNo} · {w.student.classArm?.name}
                      </p>
                    </TD>
                    {manage ? <TD className="text-right font-semibold">{naira(w.balanceKobo)}</TD> : null}
                    <TD>{w.isFrozen ? <Badge variant="danger">Frozen</Badge> : <Badge variant="success">Active</Badge>}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
      </div>
    </div>
  )
}
