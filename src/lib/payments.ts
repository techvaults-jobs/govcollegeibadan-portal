import "server-only"
import type { InvoiceStatus, Payment, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { verifyTransaction } from "@/lib/paystack"
import { writeAudit } from "@/lib/audit"
import { docNumber } from "@/lib/doc-number"

type Tx = Prisma.TransactionClient

export function invoiceStatusFor(totalKobo: number, paidKobo: number): InvoiceStatus {
  if (paidKobo >= totalKobo && totalKobo > 0) return "PAID"
  if (paidKobo > 0) return "PART_PAID"
  return "UNPAID"
}

/**
 * What to ask the payer for so the school still receives `amountKobo` after
 * Paystack's local card fee (1.5% + ₦100, the ₦100 waived under ₦2,500, the
 * whole fee capped at ₦2,000).
 */
export function chargeWithPaystackFee(amountKobo: number) {
  const flat = amountKobo >= 250_000 ? 10_000 : 0
  const grossed = Math.ceil((amountKobo + flat) / (1 - 0.015))
  const fee = Math.min(grossed - amountKobo, 200_000)
  return amountKobo + fee
}

/**
 * Puts a successful payment to work: credits the invoice, marks the store order
 * paid and takes its stock off the shelf, or loads the buttery card. Runs inside
 * the same transaction that marked the payment SUCCESS, so the two can never
 * disagree.
 */
async function applyPayment(tx: Tx, payment: Payment) {
  if (payment.purpose === "INVOICE" && payment.invoiceId) {
    const invoice = await tx.invoice.update({
      where: { id: payment.invoiceId },
      data: { paidKobo: { increment: payment.amountKobo } },
    })
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: invoiceStatusFor(invoice.totalKobo, invoice.paidKobo) } })
  }

  if (payment.purpose === "STORE_ORDER" && payment.orderId) {
    const claimed = await tx.storeOrder.updateMany({
      where: { id: payment.orderId, status: "PENDING_PAYMENT" },
      data: { status: "PAID" },
    })
    if (claimed.count === 1) {
      const items = await tx.storeOrderItem.findMany({ where: { orderId: payment.orderId } })
      for (const item of items) {
        // Stock may dip below zero if two parents paid for the last blazer at
        // once; the store keeper sees it as a negative count to reorder, and the
        // parent who paid still gets the item. Refusing a paid order is worse.
        await tx.product.update({ where: { id: item.productId }, data: { stock: { decrement: item.quantity } } })
      }
    }
  }

  if (payment.purpose === "WALLET_TOPUP" && payment.walletId) {
    const wallet = await tx.wallet.update({
      where: { id: payment.walletId },
      data: { balanceKobo: { increment: payment.amountKobo } },
    })
    await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        type: "TOPUP",
        amountKobo: payment.amountKobo,
        balanceAfterKobo: wallet.balanceKobo,
        reference: `TOPUP-${payment.reference}`,
        description: payment.channel === "PAYSTACK" ? "Online top-up" : `Top-up (${payment.channel.toLowerCase().replace("_", " ")})`,
      },
    })
  }
}

export type SettleResult = { status: "SUCCESS" | "FAILED" | "PENDING" | "NOT_FOUND"; payment?: Payment; message?: string }

/**
 * Settles a Paystack payment from its reference. Safe to call any number of
 * times from the callback page and the webhook at once: the payment is claimed
 * with a conditional update, so only the first caller applies it.
 */
export async function settlePaystackPayment(reference: string): Promise<SettleResult> {
  const payment = await prisma.payment.findUnique({ where: { reference } })
  if (!payment) return { status: "NOT_FOUND" }
  if (payment.status === "SUCCESS") return { status: "SUCCESS", payment }

  const tx = await verifyTransaction(reference)
  const expected = payment.chargeKobo ?? payment.amountKobo

  if (tx.status === "success") {
    if (tx.currency !== "NGN" || tx.amount < expected) {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: "PENDING" },
        data: {
          status: "FAILED",
          note: `Paystack reported ${tx.currency} ${tx.amount / 100}, expected NGN ${expected / 100}`,
          gatewayData: tx as object,
        },
      })
      await writeAudit({
        userId: null,
        action: "PAYMENT",
        entityType: "Payment",
        entityId: reference,
        detail: { mismatch: tx.amount },
        success: false,
      })
      return { status: "FAILED", message: "The amount paid did not match. The bursar has been alerted; please contact the school." }
    }

    const settled = await prisma.$transaction(async (db) => {
      const claim = await db.payment.updateMany({
        where: { id: payment.id, status: { not: "SUCCESS" } },
        data: {
          status: "SUCCESS",
          paidAt: tx.paid_at ? new Date(tx.paid_at) : new Date(),
          feesKobo: tx.fees ?? null,
          payerEmail: tx.customer?.email ?? payment.payerEmail,
          gatewayData: { id: tx.id, channel: tx.channel, gateway_response: tx.gateway_response, amount: tx.amount },
        },
      })
      if (claim.count === 0) return null
      const fresh = await db.payment.findUniqueOrThrow({ where: { id: payment.id } })
      await applyPayment(db, fresh)
      return fresh
    })
    const final = settled ?? (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }))
    if (settled) {
      await writeAudit({
        userId: payment.paidById,
        action: "PAYMENT",
        entityType: "Payment",
        entityId: reference,
        detail: { amountKobo: payment.amountKobo, purpose: payment.purpose },
      })
    }
    return { status: "SUCCESS", payment: final }
  }

  if (tx.status === "failed" || tx.status === "abandoned" || tx.status === "reversed") {
    await prisma.payment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: { status: tx.status === "abandoned" ? "ABANDONED" : "FAILED", note: tx.gateway_response },
    })
    return { status: "FAILED", payment, message: tx.gateway_response || "The payment did not go through." }
  }

  return { status: "PENDING", payment, message: "Paystack is still processing this payment." }
}

/**
 * A payment the bursar keys in by hand: a bank transfer seen on the statement,
 * cash at the bursary, or a POS slip. It is SUCCESS at once and applied in the
 * same transaction.
 */
export async function recordOfflinePayment(input: {
  purpose: Payment["purpose"]
  channel: Exclude<Payment["channel"], "PAYSTACK">
  amountKobo: number
  invoiceId?: string
  orderId?: string
  walletId?: string
  note?: string
  payerName?: string
  recordedById: string
  paidAt?: Date
}) {
  const payment = await prisma.$transaction(async (db) => {
    const created = await db.payment.create({
      data: {
        reference: docNumber("RCP"),
        purpose: input.purpose,
        channel: input.channel,
        status: "SUCCESS",
        amountKobo: input.amountKobo,
        invoiceId: input.invoiceId,
        orderId: input.orderId,
        walletId: input.walletId,
        note: input.note,
        payerName: input.payerName,
        recordedById: input.recordedById,
        paidById: input.recordedById,
        paidAt: input.paidAt ?? new Date(),
      },
    })
    await applyPayment(db, created)
    return created
  })
  await writeAudit({
    userId: input.recordedById,
    action: "PAYMENT",
    entityType: "Payment",
    entityId: payment.reference,
    detail: { channel: input.channel, amountKobo: input.amountKobo, purpose: input.purpose },
  })
  return payment
}
