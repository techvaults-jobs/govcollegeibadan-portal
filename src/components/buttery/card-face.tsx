import Image from "next/image"
import { formatCard } from "@/lib/wallet"
import { naira } from "@/lib/utils"

/** The buttery card as it looks in the hand: navy and maroon like the crest. */
export function CardFace({
  cardNumber,
  name,
  balanceKobo,
  frozen,
}: {
  cardNumber: string
  name: string
  balanceKobo: number
  frozen: boolean
}) {
  return (
    <div className="relative aspect-[1.586] w-full max-w-sm overflow-hidden rounded-2xl bg-gradient-to-br from-navy via-navy to-maroon p-5 text-white shadow-lg">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/5" />
      <div className="flex items-start justify-between">
        <div>
          <p className="font-heading text-sm font-bold uppercase tracking-wide">GCI Buttery Card</p>
          <p className="text-[10px] uppercase tracking-[0.2em] text-gold">Learning to Serve</p>
        </div>
        <Image loading="eager" src="/brand/shield.png" alt="" width={34} height={40} />
      </div>
      <p className="mt-6 text-xs text-white/70">Balance</p>
      <p className="font-heading text-3xl font-bold">{naira(balanceKobo)}</p>
      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between">
        <div>
          <p className="font-mono text-base tracking-widest">{formatCard(cardNumber)}</p>
          <p className="text-xs uppercase text-white/80">{name}</p>
        </div>
        {frozen ? <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase">Frozen</span> : null}
      </div>
    </div>
  )
}
