import "server-only"
import { prisma } from "@/lib/prisma"
import { chargeWithPaystackFee } from "@/lib/payments"
import { initializeTransaction } from "@/lib/paystack"
import { docNumber } from "@/lib/doc-number"
import { getSettings } from "@/lib/terms"

/** Shared by fees, store orders and buttery top-ups: create the pending payment and get Paystack's checkout page. */
export async function startCheckout(input: {
  user: { id: string; email: string | null; name: string }
  purpose: "INVOICE" | "STORE_ORDER" | "WALLET_TOPUP"
  amountKobo: number
  link: { invoiceId?: string; orderId?: string; walletId?: string }
  label: string
}) {
  const settings = await getSettings()
  const chargeKobo = settings.passPaystackFee ? chargeWithPaystackFee(input.amountKobo) : input.amountKobo
  // Paystack needs an email. Students have none, so their payments carry the
  // school's own address and the receipt goes through the portal instead.
  const email = input.user.email ?? process.env.SEED_ADMIN_EMAIL ?? "payments@governmentcollegeibadan.com"
  const reference = docNumber("PAY")
  await prisma.payment.create({
    data: {
      reference,
      purpose: input.purpose,
      channel: "PAYSTACK",
      amountKobo: input.amountKobo,
      chargeKobo,
      payerEmail: email,
      payerName: input.user.name,
      paidById: input.user.id,
      note: input.label,
      ...input.link,
    },
  })
  const appUrl = process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000"
  const checkout = await initializeTransaction({
    email,
    amountKobo: chargeKobo,
    reference,
    callbackUrl: `${appUrl}/payments/callback`,
    metadata: {
      purpose: input.purpose,
      label: input.label,
      custom_fields: [{ display_name: "For", variable_name: "for", value: input.label }],
    },
  })
  return checkout.authorization_url
}
