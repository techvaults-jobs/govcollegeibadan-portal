"use client"

import { useMemo, useState } from "react"
import { Minus, Plus, ShoppingCart, Trash2 } from "lucide-react"
import { placeOrder } from "@/app/actions/store"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { naira, labelize } from "@/lib/utils"

type Product = {
  id: string
  name: string
  category: string
  priceKobo: number
  stock: number
  sizes: string[]
  levels: string[]
  description: string | null
}
type Child = { id: string; name: string; level: string | null }
type Line = { productId: string; size?: string; qty: number }

export function Shop({ products, students, online }: { products: Product[]; students: Child[]; online: boolean }) {
  const [childId, setChildId] = useState(students[0]?.id ?? "")
  const [category, setCategory] = useState("")
  const [cart, setCart] = useState<Line[]>([])
  const [sizes, setSizes] = useState<Record<string, string>>({})
  const child = students.find((c) => c.id === childId)

  const shown = useMemo(
    () =>
      products.filter(
        (p) => (!category || p.category === category) && (!p.levels.length || (child?.level && p.levels.includes(child.level)))
      ),
    [products, category, child]
  )
  const categories = [...new Set(products.map((p) => p.category))]
  const total = cart.reduce((sum, l) => sum + l.qty * (products.find((p) => p.id === l.productId)?.priceKobo ?? 0), 0)

  const add = (p: Product) => {
    const size = p.sizes.length ? sizes[p.id] || p.sizes[0] : undefined
    setCart((c) => {
      const i = c.findIndex((l) => l.productId === p.id && l.size === size)
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: Math.min(l.qty + 1, 20) } : l))
      return [...c, { productId: p.id, size, qty: 1 }]
    })
  }
  const bump = (i: number, d: number) => setCart((c) => c.map((l, j) => (j === i ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0))

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {students.length > 1 ? (
            <Select
              value={childId}
              onChange={(e) => {
                setChildId(e.target.value)
                setCart([])
              }}
              className="w-auto"
              aria-label="Ordering for"
            >
              {students.map((c) => (
                <option key={c.id} value={c.id}>
                  For {c.name}
                </option>
              ))}
            </Select>
          ) : null}
          <Button variant={category === "" ? "secondary" : "outline"} size="sm" onClick={() => setCategory("")}>
            All
          </Button>
          {categories.map((c) => (
            <Button key={c} variant={category === c ? "secondary" : "outline"} size="sm" onClick={() => setCategory(c)}>
              {labelize(c)}
            </Button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {shown.map((p) => (
            <div key={p.id} className="surface-card flex flex-col p-4">
              <Badge variant="gold" className="w-fit">
                {labelize(p.category)}
              </Badge>
              <p className="mt-2 font-heading text-lg font-bold text-navy">{p.name}</p>
              {p.description ? <p className="text-xs text-muted-foreground">{p.description}</p> : null}
              <p className="mt-2 font-heading text-xl font-bold text-maroon">{naira(p.priceKobo)}</p>
              <p className="text-xs text-muted-foreground">{p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}</p>
              <div className="mt-auto flex gap-2 pt-3">
                {p.sizes.length ? (
                  <Select
                    value={sizes[p.id] ?? p.sizes[0]}
                    onChange={(e) => setSizes((s) => ({ ...s, [p.id]: e.target.value }))}
                    className="h-9 w-24"
                    aria-label={`Size for ${p.name}`}
                  >
                    {p.sizes.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                ) : null}
                <Button size="sm" className="flex-1" disabled={p.stock === 0} onClick={() => add(p)}>
                  <Plus /> Add
                </Button>
              </div>
            </div>
          ))}
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing in this category for {child?.name}&apos;s class.</p>
          ) : null}
        </div>
      </div>

      <div className="surface-card h-fit p-5 xl:sticky xl:top-20">
        <p className="flex items-center gap-2 font-heading text-lg font-bold text-navy">
          <ShoppingCart className="h-5 w-5" /> Cart{" "}
          {child ? <span className="text-sm font-normal text-muted-foreground">for {child.name}</span> : null}
        </p>
        {cart.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">Your cart is empty.</p> : null}
        <ul className="mt-3 divide-y">
          {cart.map((l, i) => {
            const p = products.find((x) => x.id === l.productId)!
            return (
              <li key={`${l.productId}-${l.size}`} className="flex items-center gap-2 py-2 text-sm">
                <span className="flex-1">
                  {p.name}
                  {l.size ? <span className="text-muted-foreground"> ({l.size})</span> : null}
                  <span className="block text-xs text-muted-foreground">{naira(p.priceKobo * l.qty)}</span>
                </span>
                <Button size="icon" variant="ghost" onClick={() => bump(i, -1)} aria-label="Less">
                  {l.qty === 1 ? <Trash2 /> : <Minus />}
                </Button>
                <span className="w-5 text-center font-semibold">{l.qty}</span>
                <Button size="icon" variant="ghost" onClick={() => bump(i, 1)} aria-label="More">
                  <Plus />
                </Button>
              </li>
            )
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t pt-3">
          <span className="font-semibold">Total</span>
          <span className="font-heading text-2xl font-bold text-maroon">{naira(total)}</span>
        </div>
        <ActionForm action={placeOrder} onSuccess={() => setCart([])} className="mt-4">
          <input type="hidden" name="studentId" value={childId} />
          <input type="hidden" name="cart" value={JSON.stringify(cart)} />
          <SubmitButton size="lg" className="w-full" disabled={cart.length === 0} pendingText="Placing order…">
            {online ? "Checkout with Paystack" : "Place order"}
          </SubmitButton>
        </ActionForm>
        <p className="mt-2 text-xs text-muted-foreground">
          Collect paid orders at the school store. You will see when your order is ready.
        </p>
      </div>
    </div>
  )
}
