import { naira } from "@/lib/utils"

export function OrderItems({
  items,
}: {
  items: { id: string; quantity: number; size: string | null; unitPriceKobo: number; product: { name: string } }[]
}) {
  return (
    <ul className="text-sm">
      {items.map((i) => (
        <li key={i.id}>
          {i.quantity} × {i.product.name}
          {i.size ? ` (${i.size})` : ""} <span className="text-muted-foreground">· {naira(i.quantity * i.unitPriceKobo)}</span>
        </li>
      ))}
    </ul>
  )
}
