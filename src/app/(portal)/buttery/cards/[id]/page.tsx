import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { fullName } from "@/lib/utils"
import { topUpCash, adjustBalance, setCardFrozen, changeCardPin } from "@/app/actions/buttery"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { CardFace } from "@/components/buttery/card-face"
import { CardHistory } from "@/components/buttery/card-history"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export const metadata: Metadata = { title: "Buttery Card" }

export default async function CardDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("buttery.manage")
  const { id } = await params
  const wallet = await prisma.wallet.findUnique({
    where: { id },
    include: { student: { include: { classArm: true } }, transactions: { orderBy: { createdAt: "desc" }, take: 100 } },
  })
  if (!wallet) notFound()
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/buttery/cards", label: "All cards" }}
        title={fullName(wallet.student)}
        description={`${wallet.student.admissionNo} · ${wallet.student.classArm?.name ?? ""}`}
      />
      <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <CardFace
            cardNumber={wallet.cardNumber}
            name={`${wallet.student.firstName} ${wallet.student.lastName}`}
            balanceKobo={wallet.balanceKobo}
            frozen={wallet.isFrozen}
          />
          <ActionForm action={setCardFrozen}>
            <input type="hidden" name="walletId" value={wallet.id} />
            <input type="hidden" name="freeze" value={wallet.isFrozen ? "0" : "1"} />
            <SubmitButton variant={wallet.isFrozen ? "secondary" : "outline"} className="w-full">
              {wallet.isFrozen ? "Unfreeze card" : "Freeze card"}
            </SubmitButton>
          </ActionForm>
          <Card>
            <CardHeader>
              <CardTitle>Cash top-up</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={topUpCash} resetOnSuccess className="flex flex-col gap-3">
                <input type="hidden" name="walletId" value={wallet.id} />
                <Input name="amount" inputMode="decimal" placeholder="Amount (₦)" required aria-label="Amount" />
                <Input name="note" placeholder="Brought by…" aria-label="Note" />
                <SubmitButton>Add to card</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Correction</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={adjustBalance} resetOnSuccess className="flex flex-col gap-3" confirm="Change this card's balance?">
                <input type="hidden" name="walletId" value={wallet.id} />
                <Field label="Amount (₦)" htmlFor="adj" hint="500 refunds ₦500; -500 takes ₦500 back.">
                  <Input id="adj" name="amount" required />
                </Field>
                <Field label="Reason" htmlFor="reason">
                  <Input id="reason" name="reason" required placeholder="e.g. Charged twice for one meat pie" />
                </Field>
                <SubmitButton variant="outline">Apply correction</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Reset PIN</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={changeCardPin} resetOnSuccess className="flex gap-2">
                <input type="hidden" name="walletId" value={wallet.id} />
                <Input name="pin" inputMode="numeric" maxLength={4} placeholder="New" aria-label="New PIN" required />
                <Input name="confirm" inputMode="numeric" maxLength={4} placeholder="Again" aria-label="Confirm PIN" required />
                <SubmitButton variant="outline">Set</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Statement</CardTitle>
          </CardHeader>
          <CardHistory txns={wallet.transactions} />
        </Card>
      </div>
    </div>
  )
}
