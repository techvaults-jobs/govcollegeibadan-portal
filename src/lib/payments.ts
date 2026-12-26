import "server-only"
import type { InvoiceStatus, Payment, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { verifyTransaction } from "@/lib/paystack"
import { writeAudit } from "@/lib/audit"
import { docNumber } from "@/lib/doc-number"
import { UserError } from "@/lib/errors"
import { notifyFamilies } from "@/lib/notify"
import { naira } from "@/lib/utils"

type Tx = Prisma.TransactionClient

export function invoiceStatusFor(totalKobo: number, paidKobo: number): InvoiceStatus {
  // A full scholarship leaves nothing to pay, which counts as paid.
  if (paidKobo >= totalKobo) return "PAID"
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
    const balance = invoice.totalKobo - invoice.paidKobo
    await notifyFamilies(
      [invoice.studentId],
      {
        title: `Payment received: ${naira(payment.amountKobo)}`,
        message:
          balance > 0
            ? `School fees payment received. ${naira(balance)} is still owed on the invoice.`
            : "School fees payment received. The invoice is fully paid.",
        actionUrl: `/receipts/${payment.reference}`,
      },
      tx
    )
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
      const order = await tx.storeOrder.findUniqueOrThrow({ where: { id: payment.orderId } })
      await notifyFamilies(
        [order.studentId],
        {
          title: `Store order ${order.number} paid`,
          message: `${naira(payment.amountKobo)} received. The store will tell you when it is ready for collection.`,
          actionUrl: `/receipts/${payment.reference}`,
        },
        tx
      )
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
    await notifyFamilies(
      [wallet.studentId],
      {
        title: `Buttery card topped up: ${naira(payment.amountKobo)}`,
        message: `The card balance is now ${naira(wallet.balanceKobo)}.`,
        actionUrl: `/receipts/${payment.reference}`,
      },
      tx
    )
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

/**
 * Takes back a successful payment recorded by mistake: a transfer that bounced,
 * a cash entry keyed twice, a payment against the wrong student. Undoes its
 * effect in the same transaction that marks it REVERSED, so the two never
 * disagree. Money already received is refunded outside the portal (bank or
 * Paystack dashboard); this corrects the records.
 */
export async function reversePayment(input: { paymentId: string; reason: string; reversedById: string }) {
  const payment = await prisma.$transaction(async (tx) => {
    const claim = await tx.payment.updateMany({
      where: { id: input.paymentId, status: "SUCCESS" },
      data: { status: "REVERSED", reversedAt: new Date(), reversedById: input.reversedById, reversalReason: input.reason },
    })
    if (claim.count === 0) throw new UserError("Only a successful payment can be reversed, and only once.")
    const p = await tx.payment.findUniqueOrThrow({ where: { id: input.paymentId } })
    let studentId: string | null = null

    if (p.purpose === "INVOICE" && p.invoiceId) {
      const invoice = await tx.invoice.update({ where: { id: p.invoiceId }, data: { paidKobo: { decrement: p.amountKobo } } })
      await tx.invoice.update({ where: { id: invoice.id }, data: { status: invoiceStatusFor(invoice.totalKobo, invoice.paidKobo) } })
      studentId = invoice.studentId
    }

    if (p.purpose === "STORE_ORDER" && p.orderId) {
      const order = await tx.storeOrder.findUniqueOrThrow({ where: { id: p.orderId }, include: { items: true } })
      studentId = order.studentId
      // A second payment for the same order (paid twice) still covers it.
      const stillPaid = await tx.payment.count({ where: { orderId: order.id, status: "SUCCESS" } })
      if (stillPaid === 0) {
        if (order.status === "COLLECTED")
          throw new UserError("This order was already handed over. Recover the items first, then cancel the order.")
        const reopened = await tx.storeOrder.updateMany({
          where: { id: order.id, status: { in: ["PAID", "READY"] } },
          data: { status: "PENDING_PAYMENT" },
        })
        if (reopened.count === 1) {
          for (const item of order.items) {
            await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } })
          }
        }
      }
    }

    if (p.purpose === "WALLET_TOPUP" && p.walletId) {
      const taken = await tx.wallet.updateMany({
        where: { id: p.walletId, balanceKobo: { gte: p.amountKobo } },
        data: { balanceKobo: { decrement: p.amountKobo } },
      })
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { id: p.walletId } })
      if (taken.count === 0)
        throw new UserError(
          `The card has only ${naira(wallet.balanceKobo)} left; the rest of this top-up was already spent. Use a balance correction instead.`
        )
      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: "ADJUSTMENT",
          amountKobo: -p.amountKobo,
          balanceAfterKobo: wallet.balanceKobo,
          reference: `REVERSAL-${p.reference}`,
          description: `Top-up ${p.reference} reversed`,
          operatorId: input.reversedById,
        },
      })
      studentId = wallet.studentId
    }

    if (studentId) {
      await notifyFamilies(
        [studentId],
        {
          title: `Payment ${p.reference} reversed`,
          message: `The bursary reversed ${naira(p.amountKobo)}: ${input.reason}. Contact the bursary if you have questions.`,
          actionUrl: `/receipts/${p.reference}`,
        },
        tx
      )
    }
    return p
  })
  await writeAudit({
    userId: input.reversedById,
    action: "UPDATE",
    entityType: "Payment",
    entityId: payment.reference,
    detail: { reversed: true, amountKobo: payment.amountKobo, purpose: payment.purpose, reason: input.reason },
  })
  return payment
}
