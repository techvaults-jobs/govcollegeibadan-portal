"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError, canSeeStudent, getCurrentUser, type CurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { naira, toKobo } from "@/lib/utils"
import { docNumber } from "@/lib/doc-number"
import { chargeCard, formatCard, hashPin, newCardNumber, normaliseCard, validPin } from "@/lib/wallet"
import { startCheckout } from "@/lib/checkout"
import { recordOfflinePayment } from "@/lib/payments"
import { writeAudit } from "@/lib/audit"

const MIN_TOPUP_KOBO = 50_000
const MAX_TOPUP_KOBO = 10_000_000

/** Parents, the student, or the bursary may act on a card; nobody else. */
async function assertCardAccess(user: CurrentUser, walletId: string, { parentOnly = false } = {}) {
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { id: walletId } })
  if (can(user.role, "buttery.manage")) return wallet
  if (parentOnly && user.role !== "PARENT") throw new ActionError("Only a parent can change this.")
  if (!(await canSeeStudent(user, wallet.studentId))) throw new ActionError("This is not your card.")
  return wallet
}

async function signedIn() {
  const user = await getCurrentUser()
  if (!user) throw new ActionError("Please sign in again.")
  return user
}

// ─── Till ──────────────────────────────────────────────────────────────────

/** Who owns this card? Shown at the till before the PIN, so the operator can check the face. Never the balance. */
export async function findCard(cardNumber: string) {
  await assertCapability("buttery.sell")
  const wallet = await prisma.wallet.findUnique({
    where: { cardNumber: normaliseCard(cardNumber) },
    include: { student: { include: { classArm: true, house: true } } },
  })
  if (!wallet) return null
  return {
    name: `${wallet.student.firstName} ${wallet.student.lastName}`,
    admissionNo: wallet.student.admissionNo,
    className: wallet.student.classArm?.name ?? "",
    house: wallet.student.house?.name ?? "",
    isFrozen: wallet.isFrozen,
  }
}

export async function chargeAtTill(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("buttery.sell")
    const items = z
      .array(z.object({ itemId: z.string(), qty: z.number().int().min(1).max(50) }))
      .parse(JSON.parse(String(form.get("items") || "[]")))
    const result = await chargeCard({
      cardNumber: String(form.get("cardNumber") ?? ""),
      pin: String(form.get("pin") ?? ""),
      items,
      operatorId: user.id,
    })
    revalidatePath("/buttery")
    return ok(`Charged ${naira(result.totalKobo)} to ${result.student.firstName}. Balance left: ${naira(result.balanceKobo)}.`, {
      reference: result.txn.reference,
    })
  })
}

// ─── Cards ─────────────────────────────────────────────────────────────────

export async function issueCard(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await signedIn()
    const studentId = String(form.get("studentId"))
    if (!can(user.role, "buttery.manage") && !(user.role === "PARENT" && (await canSeeStudent(user, studentId))))
      throw new ActionError("Only a parent or the bursary can issue a card.")
    const pin = String(form.get("pin") ?? "")
    if (!validPin(pin)) return fail("Choose a 4-digit PIN that is not too easy to guess (not 0000, 1111 or 1234).")
    if (await prisma.wallet.findUnique({ where: { studentId } })) return fail("This student already has a card.")
    const limit = text(form, "dailyLimit")
    const dailyLimitKobo = limit ? toKobo(limit) : null
    const wallet = await prisma.wallet.create({
      data: { studentId, cardNumber: await newCardNumber(), pinHash: await hashPin(pin), dailyLimitKobo },
    })
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Wallet", entityId: wallet.id, detail: { studentId } })
    revalidatePath("/buttery/cards")
    revalidatePath("/my/wallet")
    return ok(`Card ${formatCard(wallet.cardNumber)} issued. Collect the physical card from the bursary.`)
  })
}

export async function setCardFrozen(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await signedIn()
    const wallet = await assertCardAccess(user, String(form.get("walletId")))
    const freeze = form.get("freeze") === "1"
    // Unfreezing also clears wrong-PIN tries, so a card frozen by guesses works again.
    await prisma.wallet.update({ where: { id: wallet.id }, data: { isFrozen: freeze, ...(freeze ? {} : { failedPinCount: 0 }) } })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Wallet", entityId: wallet.id, detail: { frozen: freeze } })
    revalidatePath("/my/wallet")
    revalidatePath("/buttery/cards")
    return ok(freeze ? "Card frozen. Nothing can be bought with it until it is unfrozen." : "Card unfrozen.")
  })
}

export async function changeCardPin(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await signedIn()
    const wallet = await assertCardAccess(user, String(form.get("walletId")))
    const pin = String(form.get("pin") ?? "")
    if (!validPin(pin)) return fail("Choose a 4-digit PIN that is not too easy to guess.")
    if (pin !== String(form.get("confirm") ?? "")) return fail("The two PINs do not match.")
    await prisma.wallet.update({ where: { id: wallet.id }, data: { pinHash: await hashPin(pin), failedPinCount: 0 } })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Wallet", entityId: wallet.id, detail: "pin changed" })
    return ok("PIN changed.")
  })
}

export async function setDailyLimit(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await signedIn()
    const wallet = await assertCardAccess(user, String(form.get("walletId")), { parentOnly: true })
    const raw = text(form, "dailyLimit")
    const dailyLimitKobo = raw ? toKobo(raw) : null
    if (raw && !dailyLimitKobo) return fail("Enter the limit in naira, or leave it empty for no limit.")
    await prisma.wallet.update({ where: { id: wallet.id }, data: { dailyLimitKobo } })
    revalidatePath("/my/wallet")
    return ok(dailyLimitKobo ? `Daily limit set to ${naira(dailyLimitKobo)}.` : "Daily limit removed.")
  })
}

export async function topUpOnline(_: ActionState, form: FormData): Promise<ActionState> {
  let checkoutUrl: string | null = null
  const state = await runAction(async () => {
    const user = await signedIn()
    const wallet = await assertCardAccess(user, String(form.get("walletId")))
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo || amountKobo < MIN_TOPUP_KOBO || amountKobo > MAX_TOPUP_KOBO)
      return fail(`Top up between ${naira(MIN_TOPUP_KOBO)} and ${naira(MAX_TOPUP_KOBO)}.`)
    const student = await prisma.student.findUniqueOrThrow({ where: { id: wallet.studentId } })
    checkoutUrl = await startCheckout({
      user,
      purpose: "WALLET_TOPUP",
      amountKobo,
      link: { walletId: wallet.id },
      label: `Buttery card top-up for ${student.firstName} ${student.lastName}`,
    })
    return ok("Taking you to Paystack…")
  })
  if (checkoutUrl) redirect(checkoutUrl)
  return state
}

/** Cash handed in at the bursary for a card. */
export async function topUpCash(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("buttery.manage")
    const walletId = String(form.get("walletId"))
    const amountKobo = toKobo(form.get("amount"))
    if (!amountKobo || amountKobo > MAX_TOPUP_KOBO) return fail("Enter a valid amount.")
    await recordOfflinePayment({
      purpose: "WALLET_TOPUP",
      channel: "CASH",
      amountKobo,
      walletId,
      recordedById: user.id,
      note: text(form, "note"),
    })
    revalidatePath("/buttery/cards")
    return ok(`${naira(amountKobo)} added to the card.`)
  })
}

/**
 * A correction by the bursary: a refund for a wrong charge (positive) or taking
 * back money loaded by mistake (negative). Never below zero, and always with a reason.
 */
export async function adjustBalance(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("buttery.manage")
    const walletId = String(form.get("walletId"))
    const reason = text(form, "reason")
    if (!reason) return fail("Say why the balance is being changed.")
    const raw = String(form.get("amount") ?? "").trim()
    const negative = raw.startsWith("-")
    const kobo = toKobo(raw.replace(/^[-+]/, ""))
    if (!kobo) return fail("Enter an amount, e.g. 500 to refund or -500 to take back.")
    const amountKobo = negative ? -kobo : kobo

    await prisma.$transaction(async (tx) => {
      const moved = await tx.wallet.updateMany({
        where: { id: walletId, ...(amountKobo < 0 ? { balanceKobo: { gte: -amountKobo } } : {}) },
        data: { balanceKobo: { increment: amountKobo } },
      })
      if (moved.count === 0) throw new ActionError("The card does not have that much to take back.")
      const after = await tx.wallet.findUniqueOrThrow({ where: { id: walletId } })
      await tx.walletTransaction.create({
        data: {
          walletId,
          type: amountKobo > 0 ? "REFUND" : "ADJUSTMENT",
          amountKobo,
          balanceAfterKobo: after.balanceKobo,
          reference: docNumber("ADJ"),
          description: reason,
          operatorId: user.id,
        },
      })
    })
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "Wallet", entityId: walletId, detail: { amountKobo, reason } })
    revalidatePath("/buttery/cards")
    return ok(`Balance ${amountKobo > 0 ? "increased" : "reduced"} by ${naira(Math.abs(amountKobo))}.`)
  })
}

// ─── Buttery items ─────────────────────────────────────────────────────────

export async function saveButteryItem(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("buttery.manage")
    const id = text(form, "id")
    const priceKobo = toKobo(form.get("price"))
    if (!priceKobo) return fail("Enter the price in naira.")
    const addStock = Number(form.get("addStock") || 0)
    if (!Number.isInteger(addStock)) return fail("Stock must be a whole number.")
    if (id) {
      const item = await prisma.butteryItem.update({
        where: { id },
        data: { priceKobo, stock: { increment: addStock }, isActive: form.get("isActive") === "on" },
      })
      await writeAudit({ userId: user.id, action: "UPDATE", entityType: "ButteryItem", entityId: id, detail: { priceKobo, addStock } })
      revalidatePath("/buttery/items")
      return ok(`${item.name} updated (${item.stock} in stock).`)
    }
    const name = text(form, "name")
    if (!name) return fail("Name the item.")
    const item = await prisma.butteryItem.create({
      data: { name, priceKobo, stock: Math.max(0, addStock), category: text(form, "category") ?? "Snacks" },
    })
    revalidatePath("/buttery/items")
    return ok(`${item.name} added.`)
  })
}
