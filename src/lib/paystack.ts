import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import { UserError } from "@/lib/errors"

const BASE = "https://api.paystack.co"

export function paystackConfigured() {
  return Boolean(process.env.PAYSTACK_SECRET_KEY)
}

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY
  if (!key) throw new UserError("Online payment is not set up yet. Please pay by bank transfer and give the bursar your receipt.")
  return key
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  })
  const body = (await response.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null
  if (!response.ok || !body?.status) {
    throw new UserError(body?.message ? `Paystack: ${body.message}` : `Paystack did not answer (${response.status}). Please try again.`)
  }
  return body.data as T
}

/**
 * Starts a Paystack checkout and returns the page to send the payer to. The
 * amount is in kobo. Paystack sends the payer back to `callbackUrl?reference=…`
 * and also posts the result to the webhook; either can settle the payment.
 */
export async function initializeTransaction(input: {
  email: string
  amountKobo: number
  reference: string
  callbackUrl: string
  metadata?: Record<string, unknown>
}) {
  return call<{ authorization_url: string; access_code: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      reference: input.reference,
      callback_url: input.callbackUrl,
      currency: "NGN",
      metadata: input.metadata,
    }),
  })
}

export type PaystackTransaction = {
  id: number
  status: "success" | "failed" | "abandoned" | "ongoing" | "pending" | "processing" | "queued" | "reversed"
  reference: string
  amount: number
  fees: number | null
  currency: string
  paid_at: string | null
  channel: string
  gateway_response: string
  customer: { email: string }
}

/** Asks Paystack what really happened. The only answer a payment is ever settled on. */
export async function verifyTransaction(reference: string) {
  return call<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`)
}

/** True when the webhook body was signed with our secret key (HMAC-SHA512). */
export function validWebhookSignature(rawBody: string, signature: string | null) {
  const key = process.env.PAYSTACK_SECRET_KEY
  if (!key || !signature) return false
  const expected = createHmac("sha512", key).update(rawBody).digest("hex")
  const a = Buffer.from(expected, "utf8")
  const b = Buffer.from(signature, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}
