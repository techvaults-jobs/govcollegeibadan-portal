import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2, Clock, XCircle } from "lucide-react"
import { settlePaystackPayment } from "@/lib/payments"
import { naira } from "@/lib/utils"
import { PURPOSE_LABELS } from "@/lib/options"
import { Brand } from "@/components/layout/brand"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = { title: "Payment" }
export const dynamic = "force-dynamic"

/**
 * Where Paystack sends the payer back. The payment is verified with Paystack
 * here (and by the webhook); the page only reports the outcome. It works even
 * if the payer's session ran out while paying, so it shows no personal details.
 */
export default async function PaymentCallback({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const params = await searchParams
  const reference = params.reference ?? params.trxref
  let result: Awaited<ReturnType<typeof settlePaystackPayment>> | null = null
  let failure: string | null = null
  if (reference) {
    try {
      result = await settlePaystackPayment(reference)
    } catch (error) {
      console.error("[paystack] callback settle failed", reference, error)
      failure =
        "We could not confirm the payment with Paystack just now. If you were charged, it will be confirmed automatically within a few minutes."
    }
  }

  const status = result?.status
  const icon =
    status === "SUCCESS" ? (
      <CheckCircle2 className="h-14 w-14 text-emerald-600" />
    ) : status === "PENDING" || failure ? (
      <Clock className="h-14 w-14 text-amber-500" />
    ) : (
      <XCircle className="h-14 w-14 text-destructive" />
    )
  const title =
    status === "SUCCESS" ? "Payment received" : status === "PENDING" || failure ? "Payment being confirmed" : "Payment not completed"
  const back =
    result?.payment?.purpose === "STORE_ORDER" ? "/my/orders" : result?.payment?.purpose === "WALLET_TOPUP" ? "/my/wallet" : "/my/fees"

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6">
      <Brand />
      <div className="surface-card mt-8 w-full max-w-md p-8 text-center">
        <div className="flex justify-center">{icon}</div>
        <h1 className="mt-4 text-2xl font-bold text-navy">{title}</h1>
        {result?.payment ? (
          <p className="mt-2 text-muted-foreground">
            {naira(result.payment.amountKobo)} · {PURPOSE_LABELS[result.payment.purpose]}
          </p>
        ) : null}
        <p className="mt-3 text-sm text-muted-foreground">
          {failure ??
            result?.message ??
            (status === "SUCCESS"
              ? "Thank you. Your receipt is ready in the portal."
              : !reference
                ? "No payment reference was given."
                : "")}
        </p>
        {reference ? <p className="mt-3 font-mono text-xs text-muted-foreground">Ref: {reference}</p> : null}
        <div className="mt-6 flex flex-col gap-2">
          {status === "SUCCESS" ? (
            <Button asChild>
              <Link href={`/receipts/${reference}`}>View receipt</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link href={back}>Back to the portal</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
