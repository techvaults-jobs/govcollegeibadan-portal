import { NextResponse } from "next/server"
import { validWebhookSignature } from "@/lib/paystack"
import { settlePaystackPayment } from "@/lib/payments"

export const dynamic = "force-dynamic"

/**
 * Paystack posts here when a charge succeeds, even if the parent closed the tab
 * before coming back. The body is trusted only when its HMAC signature matches
 * our secret key, and even then only the reference is used: the payment is
 * settled from Paystack's own verify answer, never from what was posted.
 *
 * Set this URL in the Paystack dashboard: {APP_URL}/api/paystack/webhook
 */
export async function POST(request: Request) {
  const raw = await request.text()
  if (!validWebhookSignature(raw, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 })
  }

  let event: { event?: string; data?: { reference?: string } }
  try {
    event = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 })
  }

  const reference = event.data?.reference
  if (event.event === "charge.success" && reference) {
    try {
      await settlePaystackPayment(reference)
    } catch (error) {
      // A 500 makes Paystack retry later, which is what we want if our
      // database or their verify call blinked.
      console.error("[paystack] webhook settle failed", reference, error)
      return NextResponse.json({ error: "retry" }, { status: 500 })
    }
  }
  return NextResponse.json({ received: true })
}
