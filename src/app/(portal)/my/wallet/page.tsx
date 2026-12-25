import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { paystackConfigured } from "@/lib/paystack"
import { fullName, naira } from "@/lib/utils"
import { topUpOnline, setCardFrozen, changeCardPin, setDailyLimit, issueCard } from "@/app/actions/buttery"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { CardFace } from "@/components/buttery/card-face"
import { CardHistory } from "@/components/buttery/card-history"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = { title: "Buttery Card" }

const QUICK = [2_000, 5_000, 10_000, 20_000]

export default async function MyWalletPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  if (ids.length === 0) return <EmptyState title="No student linked" />
  const students = await prisma.student.findMany({
    where: { id: { in: ids } },
    include: { wallet: { include: { transactions: { orderBy: { createdAt: "desc" }, take: 30 } } } },
  })
  const online = paystackConfigured()
  const isParent = user.role === "PARENT"

  return (
    <div className="space-y-8">
      <PageHeader
        title="Buttery Card"
        description="No cash in the hostel. Load your son's buttery card from here, see every purchase, set a daily limit, or freeze the card if it is lost."
      />
      {students.map((s) => {
        const w = s.wallet
        if (!w) {
          return (
            <Card key={s.id}>
              <CardHeader>
                <CardTitle>{fullName(s)}</CardTitle>
                <CardDescription>No buttery card yet.</CardDescription>
              </CardHeader>
              {isParent && s.isBoarder ? (
                <CardContent>
                  <ActionForm action={issueCard} className="flex max-w-md flex-col gap-3">
                    <input type="hidden" name="studentId" value={s.id} />
                    <Field
                      label="Choose a 4-digit PIN for the card"
                      htmlFor={`pin-${s.id}`}
                      hint="Tell only your child. It is typed at the buttery for every purchase."
                    >
                      <Input id={`pin-${s.id}`} name="pin" type="password" inputMode="numeric" maxLength={4} pattern="\d{4}" required />
                    </Field>
                    <Field label="Daily spending limit (₦, optional)" htmlFor={`lim-${s.id}`}>
                      <Input id={`lim-${s.id}`} name="dailyLimit" inputMode="decimal" placeholder="3000" />
                    </Field>
                    <SubmitButton>Request a card</SubmitButton>
                  </ActionForm>
                </CardContent>
              ) : null}
            </Card>
          )
        }
        return (
          <section key={s.id} className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
            <div className="space-y-4">
              <CardFace cardNumber={w.cardNumber} name={`${s.firstName} ${s.lastName}`} balanceKobo={w.balanceKobo} frozen={w.isFrozen} />
              {online ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Top up</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ActionForm action={topUpOnline} className="flex flex-col gap-3">
                      <input type="hidden" name="walletId" value={w.id} />
                      <div className="grid grid-cols-4 gap-2">
                        {QUICK.map((n) => (
                          <Button key={n} type="submit" name="amount" value={n} variant="outline" size="sm">
                            ₦{n.toLocaleString()}
                          </Button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Input name="amount" inputMode="decimal" placeholder="Other amount (₦)" aria-label="Amount" />
                        <SubmitButton pendingText="…">Pay</SubmitButton>
                      </div>
                    </ActionForm>
                  </CardContent>
                </Card>
              ) : (
                <p className="text-sm text-muted-foreground">Online top-up is not switched on yet. Top up with cash at the bursary.</p>
              )}
              <ActionForm
                action={setCardFrozen}
                confirm={w.isFrozen ? undefined : "Freeze the card? Nothing can be bought until you unfreeze it."}
              >
                <input type="hidden" name="walletId" value={w.id} />
                <input type="hidden" name="freeze" value={w.isFrozen ? "0" : "1"} />
                <SubmitButton variant={w.isFrozen ? "secondary" : "outline"} className="w-full">
                  {w.isFrozen ? "Unfreeze card" : "Freeze card (lost or stolen)"}
                </SubmitButton>
              </ActionForm>
              <Card>
                <CardHeader>
                  <CardTitle>Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {isParent ? (
                    <ActionForm action={setDailyLimit} className="flex items-end gap-2">
                      <input type="hidden" name="walletId" value={w.id} />
                      <Field
                        label="Daily limit (₦)"
                        htmlFor={`dl-${w.id}`}
                        className="flex-1"
                        hint={w.dailyLimitKobo ? `Now ${naira(w.dailyLimitKobo)} a day` : "No limit now"}
                      >
                        <Input
                          id={`dl-${w.id}`}
                          name="dailyLimit"
                          inputMode="decimal"
                          defaultValue={w.dailyLimitKobo ? w.dailyLimitKobo / 100 : ""}
                        />
                      </Field>
                      <SubmitButton variant="outline">Save</SubmitButton>
                    </ActionForm>
                  ) : null}
                  <ActionForm action={changeCardPin} resetOnSuccess className="flex items-end gap-2">
                    <input type="hidden" name="walletId" value={w.id} />
                    <Field label="New PIN" htmlFor={`np-${w.id}`}>
                      <Input id={`np-${w.id}`} name="pin" type="password" inputMode="numeric" maxLength={4} required />
                    </Field>
                    <Field label="Again" htmlFor={`cp-${w.id}`}>
                      <Input id={`cp-${w.id}`} name="confirm" type="password" inputMode="numeric" maxLength={4} required />
                    </Field>
                    <SubmitButton variant="outline">Change</SubmitButton>
                  </ActionForm>
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>{s.firstName}&apos;s purchases &amp; top-ups</CardTitle>
              </CardHeader>
              <CardHistory txns={w.transactions} />
            </Card>
          </section>
        )
      })}
    </div>
  )
}
