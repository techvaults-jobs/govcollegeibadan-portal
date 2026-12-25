"use client"

import { useState, useTransition } from "react"
import { CreditCard, Minus, Plus, Search, UserCheck, X } from "lucide-react"
import { chargeAtTill, findCard } from "@/app/actions/buttery"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { naira, cn } from "@/lib/utils"

type Item = { id: string; name: string; priceKobo: number; stock: number; category: string }
type Owner = NonNullable<Awaited<ReturnType<typeof findCard>>>

/** The buttery till: tap items, read the card, let the student type the PIN, charge. */
export function Till({ items }: { items: Item[] }) {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [card, setCard] = useState("")
  const [owner, setOwner] = useState<Owner | null | undefined>(undefined)
  const [pin, setPin] = useState("")
  const [looking, startLookup] = useTransition()
  const [category, setCategory] = useState("")

  const categories = [...new Set(items.map((i) => i.category))]
  const lines = Object.entries(cart).filter(([, q]) => q > 0)
  const total = lines.reduce((s, [id, q]) => s + q * (items.find((i) => i.id === id)?.priceKobo ?? 0), 0)
  const add = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }))
  const reset = () => {
    setCart({})
    setCard("")
    setOwner(undefined)
    setPin("")
  }
  const lookup = () => startLookup(async () => setOwner(await findCard(card)))

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={category ? "outline" : "secondary"} onClick={() => setCategory("")}>
            All
          </Button>
          {categories.map((c) => (
            <Button key={c} size="sm" variant={category === c ? "secondary" : "outline"} onClick={() => setCategory(c)}>
              {c}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
          {items
            .filter((i) => !category || i.category === category)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={item.stock <= (cart[item.id] ?? 0)}
                onClick={() => add(item.id, 1)}
                className={cn(
                  "surface-card relative flex min-h-24 flex-col items-start justify-between p-3 text-left transition hover:border-maroon/50 hover:shadow-md active:scale-[0.98] disabled:opacity-40",
                  cart[item.id] && "border-maroon ring-2 ring-maroon/20"
                )}
              >
                <span className="font-medium leading-tight">{item.name}</span>
                <span className="font-heading text-lg font-bold text-maroon">{naira(item.priceKobo)}</span>
                <span className="text-[11px] text-muted-foreground">{item.stock} left</span>
                {cart[item.id] ? (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-xs font-bold text-white">
                    {cart[item.id]}
                  </span>
                ) : null}
              </button>
            ))}
        </div>
      </div>

      {total > 0 ? (
        <a
          href="#checkout"
          className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between rounded-xl bg-maroon px-4 py-3 text-white shadow-lg xl:hidden"
        >
          <span className="text-sm">{lines.reduce((n, [, q]) => n + q, 0)} items</span>
          <span className="font-heading text-lg font-bold">Checkout {naira(total)} ↓</span>
        </a>
      ) : null}
      <div id="checkout" className="surface-card h-fit scroll-mt-20 space-y-4 p-5 xl:sticky xl:top-20">
        <div>
          <p className="font-heading text-lg font-bold text-navy">Sale</p>
          {lines.length === 0 ? <p className="text-sm text-muted-foreground">Tap items to add them.</p> : null}
          <ul className="mt-2 divide-y text-sm">
            {lines.map(([id, q]) => {
              const item = items.find((i) => i.id === id)!
              return (
                <li key={id} className="flex items-center gap-2 py-1.5">
                  <span className="flex-1">{item.name}</span>
                  <Button size="icon" variant="ghost" onClick={() => add(id, -1)} aria-label="Less">
                    <Minus />
                  </Button>
                  <span className="w-5 text-center font-semibold">{q}</span>
                  <Button size="icon" variant="ghost" onClick={() => add(id, 1)} aria-label="More" disabled={item.stock <= q}>
                    <Plus />
                  </Button>
                  <span className="w-20 text-right">{naira(q * item.priceKobo)}</span>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex items-center justify-between border-t pt-2">
            <span className="font-semibold">Total</span>
            <span className="font-heading text-3xl font-bold text-maroon">{naira(total)}</span>
          </div>
        </div>

        <div className="space-y-2 rounded-lg bg-muted/50 p-3">
          <label className="text-sm font-medium" htmlFor="card">
            Card number
          </label>
          <div className="flex gap-2">
            <Input
              id="card"
              value={card}
              onChange={(e) => {
                setCard(e.target.value)
                setOwner(undefined)
              }}
              onKeyDown={(e) => e.key === "Enter" && lookup()}
              inputMode="numeric"
              placeholder="6201 0000 0001"
              autoComplete="off"
            />
            <Button type="button" variant="secondary" onClick={lookup} disabled={!card || looking} aria-label="Find card">
              <Search />
            </Button>
          </div>
          {owner === null ? <p className="text-sm text-destructive">No card with that number.</p> : null}
          {owner ? (
            <div
              className={cn(
                "flex items-center gap-2 rounded-md p-2 text-sm",
                owner.isFrozen ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"
              )}
            >
              {owner.isFrozen ? <X className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
              <span>
                <strong>{owner.name}</strong> · {owner.className} · {owner.house}
                {owner.isFrozen ? " · FROZEN" : ""}
              </span>
            </div>
          ) : null}
        </div>

        <ActionForm action={chargeAtTill} onSuccess={reset}>
          <input type="hidden" name="cardNumber" value={card} />
          <input type="hidden" name="items" value={JSON.stringify(lines.map(([itemId, qty]) => ({ itemId, qty })))} />
          <label className="text-sm font-medium" htmlFor="pin">
            Student&apos;s PIN
          </label>
          <Input
            id="pin"
            name="pin"
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="mb-3 mt-1.5 text-center text-2xl tracking-[0.5em]"
            autoComplete="off"
          />
          <SubmitButton
            size="lg"
            className="w-full"
            disabled={!owner || owner.isFrozen || pin.length !== 4 || total === 0}
            pendingText="Charging…"
          >
            <CreditCard /> Charge {naira(total)}
          </SubmitButton>
        </ActionForm>
        <Button variant="ghost" size="sm" className="w-full" onClick={reset}>
          Clear sale
        </Button>
      </div>
    </div>
  )
}
