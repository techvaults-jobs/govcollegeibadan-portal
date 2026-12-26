import "server-only"
import { notifyFamilies } from "@/lib/notify"
import * as bcrypt from "bcryptjs"
import { randomInt } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { docNumber } from "@/lib/doc-number"
import { startOfLagosDay } from "@/lib/utils"
import { UserError } from "@/lib/errors"

/** Wrong PINs in a row before the card freezes itself. A parent or the bursar unfreezes it. */
export const MAX_PIN_TRIES = 5

export function normaliseCard(input: string) {
  return input.replace(/\D/g, "")
}

export function formatCard(card: string) {
  return card.replace(/(\d{4})(?=\d)/g, "$1 ")
}

/** 12 digits starting 6201 (GCI's card range), unique across the school. */
export async function newCardNumber() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const card = `6201${String(randomInt(0, 100_000_000)).padStart(8, "0")}`
    if (!(await prisma.wallet.findUnique({ where: { cardNumber: card } }))) return card
  }
  throw new Error("Could not find a free card number. Try again.")
}

export function validPin(pin: string) {
  return /^\d{4}$/.test(pin) && !["0000", "1234", "1111"].includes(pin)
}

export const hashPin = (pin: string) => bcrypt.hash(pin, 10)

export class CardError extends UserError {}

/**
 * Charges a buttery card. The PIN is checked first; the balance is taken with a
 * conditional update (`balance >= total`) inside the transaction, so two tills
 * charging the same card at once can never spend more than is on it. Stock comes
 * off the shelf in the same transaction, or nothing happens at all.
 */
export async function chargeCard(input: { cardNumber: string; pin: string; items: { itemId: string; qty: number }[]; operatorId: string }) {
  const cardNumber = normaliseCard(input.cardNumber)
  const wallet = await prisma.wallet.findUnique({
    where: { cardNumber },
    include: { student: { select: { firstName: true, lastName: true, admissionNo: true, status: true } } },
  })
  if (!wallet) throw new CardError("No card with that number.")
  if (wallet.isFrozen) throw new CardError("This card is frozen. The parent or bursar must unfreeze it.")
  if (wallet.student.status !== "ACTIVE") throw new CardError("This student is not active.")

  if (!(await bcrypt.compare(input.pin, wallet.pinHash))) {
    const tries = wallet.failedPinCount + 1
    await prisma.wallet.update({ where: { id: wallet.id }, data: { failedPinCount: tries, isFrozen: tries >= MAX_PIN_TRIES } })
    if (tries === MAX_PIN_TRIES)
      await notifyFamilies([wallet.studentId], {
        title: "Buttery card frozen",
        message: `${wallet.student.firstName}'s card was frozen after ${MAX_PIN_TRIES} wrong PINs at the buttery. Unfreeze it or change the PIN under Buttery card.`,
        actionUrl: "/my/wallet",
      })
    throw new CardError(tries >= MAX_PIN_TRIES ? "Wrong PIN. The card is now frozen." : `Wrong PIN. ${MAX_PIN_TRIES - tries} tries left.`)
  }
  if (wallet.failedPinCount > 0) await prisma.wallet.update({ where: { id: wallet.id }, data: { failedPinCount: 0 } })

  const wanted = input.items.filter((line) => Number.isInteger(line.qty) && line.qty > 0)
  if (wanted.length === 0) throw new CardError("Add at least one item.")
  const catalogue = await prisma.butteryItem.findMany({ where: { id: { in: wanted.map((line) => line.itemId) }, isActive: true } })
  const lines = wanted.map((line) => {
    const item = catalogue.find((c) => c.id === line.itemId)
    if (!item) throw new CardError("An item is no longer on sale. Refresh the till.")
    return { itemId: item.id, name: item.name, qty: line.qty, unitKobo: item.priceKobo }
  })
  const total = lines.reduce((sum, line) => sum + line.qty * line.unitKobo, 0)

  if (wallet.dailyLimitKobo != null) {
    const spent = await prisma.walletTransaction.aggregate({
      where: { walletId: wallet.id, type: "PURCHASE", createdAt: { gte: startOfLagosDay() } },
      _sum: { amountKobo: true },
    })
    const spentToday = -(spent._sum.amountKobo ?? 0)
    if (spentToday + total > wallet.dailyLimitKobo) {
      throw new CardError(`Over today's limit. ₦${((wallet.dailyLimitKobo - spentToday) / 100).toLocaleString("en-NG")} left for today.`)
    }
  }

  return prisma.$transaction(async (tx) => {
    const taken = await tx.wallet.updateMany({
      where: { id: wallet.id, isFrozen: false, balanceKobo: { gte: total } },
      data: { balanceKobo: { decrement: total } },
    })
    if (taken.count === 0) throw new CardError("Not enough money on the card.")
    for (const line of lines) {
      const shelf = await tx.butteryItem.updateMany({
        where: { id: line.itemId, stock: { gte: line.qty } },
        data: { stock: { decrement: line.qty } },
      })
      if (shelf.count === 0) throw new CardError(`${line.name} is out of stock.`)
    }
    const after = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id }, select: { balanceKobo: true } })
    const txn = await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: "PURCHASE",
        amountKobo: -total,
        balanceAfterKobo: after.balanceKobo,
        reference: docNumber("BTY"),
        description: lines.map((line) => `${line.qty}× ${line.name}`).join(", "),
        items: lines,
        operatorId: input.operatorId,
      },
    })
    return { txn, totalKobo: total, balanceKobo: after.balanceKobo, student: wallet.student }
  })
}
