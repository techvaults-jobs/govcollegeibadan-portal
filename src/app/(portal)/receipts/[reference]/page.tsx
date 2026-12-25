import type { Metadata } from "next"
import Image from "next/image"
import { notFound } from "next/navigation"
import { Printer } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireUser, canSeeStudent } from "@/lib/session"
import { can } from "@/lib/roles"
import { formatDateTime, fullName, naira } from "@/lib/utils"
import { PURPOSE_LABELS } from "@/lib/options"
import { termLabel } from "@/lib/terms"
import { PrintButton } from "@/components/forms/print-button"
import { StatusBadge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Receipt" }

export default async function ReceiptPage({ params }: { params: Promise<{ reference: string }> }) {
  const user = await requireUser()
  const { reference } = await params
  const payment = await prisma.payment.findUnique({
    where: { reference },
    include: {
      invoice: { include: { student: { include: { classArm: true } }, term: { include: { session: true } } } },
      order: { include: { student: { include: { classArm: true } }, items: { include: { product: true } } } },
      wallet: { include: { student: { include: { classArm: true } } } },
    },
  })
  if (!payment) notFound()
  const student = payment.invoice?.student ?? payment.order?.student ?? payment.wallet?.student
  const allowed = can(user.role, "fees.view") || payment.paidById === user.id || (student ? await canSeeStudent(user, student.id) : false)
  if (!allowed) notFound()

  const rows: [string, string][] = [
    ["Receipt no.", payment.reference],
    ["Date", formatDateTime(payment.paidAt ?? payment.createdAt)],
    ["Student", student ? `${fullName(student)} (${student.admissionNo})` : "—"],
    ["Class", student?.classArm?.name ?? "—"],
    [
      "Payment for",
      PURPOSE_LABELS[payment.purpose] +
        (payment.invoice
          ? ` · ${termLabel(payment.invoice.term)} · ${payment.invoice.number}`
          : payment.order
            ? ` · ${payment.order.number}`
            : ""),
    ],
    ["Paid via", payment.channel === "PAYSTACK" ? "Paystack (online)" : payment.channel.replace("_", " ").toLowerCase()],
    ["Paid by", payment.payerName ?? "—"],
  ]

  return (
    <div className="mx-auto max-w-2xl">
      <div className="no-print mb-4 flex justify-end">
        <PrintButton>
          <Printer /> Print receipt
        </PrintButton>
      </div>
      <div className="surface-card overflow-hidden bg-white">
        <div className="flex items-center gap-4 border-b-4 border-maroon bg-navy px-6 py-5 text-white">
          <Image src="/brand/shield.png" alt="" width={48} height={56} />
          <div>
            <p className="font-heading text-xl font-bold uppercase tracking-wide">Government College Ibadan</p>
            <p className="text-xs text-white/75">Abeokuta Express Road, Apata, Ibadan · Learning to Serve</p>
          </div>
          <p className="ml-auto font-heading text-lg font-bold text-gold">RECEIPT</p>
        </div>
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Official payment receipt</p>
            <StatusBadge status={payment.status} />
          </div>
          <dl className="divide-y">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-3 gap-3 py-2 text-sm">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="col-span-2 font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {payment.order ? (
            <ul className="mt-4 rounded-md bg-muted/50 p-3 text-sm">
              {payment.order.items.map((i) => (
                <li key={i.id} className="flex justify-between">
                  <span>
                    {i.quantity} × {i.product.name}
                    {i.size ? ` (${i.size})` : ""}
                  </span>
                  <span>{naira(i.quantity * i.unitPriceKobo)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-6 flex items-center justify-between rounded-md bg-gold-50 px-4 py-3">
            <span className="font-heading font-bold text-navy">Amount paid</span>
            <span className="font-heading text-2xl font-bold text-maroon">{naira(payment.amountKobo)}</span>
          </div>
          {payment.invoice ? (
            <p className="mt-3 text-right text-sm text-muted-foreground">
              Balance on invoice after all payments: <strong>{naira(payment.invoice.totalKobo - payment.invoice.paidKobo)}</strong>
            </p>
          ) : null}
          <p className="mt-8 text-center text-xs text-muted-foreground">
            This receipt was issued by the GCI Portal and can be verified with the bursary using its receipt number.
          </p>
        </div>
      </div>
    </div>
  )
}
