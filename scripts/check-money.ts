/**
 * Money and rules check: runs the real payment, wallet, hostel and grading code
 * against the database and fails loudly if any rule breaks. It builds its own
 * test student, invoice and card, and deletes them at the end.
 *
 * Paystack is simulated by swapping `fetch`, so no network or real keys are
 * needed, and the same code path the live callback and webhook use is tested.
 *
 *   npm run check:all          (needs DATABASE_URL; never point it at production)
 */
import { createHmac } from "node:crypto"
import * as bcrypt from "bcryptjs"
import { prisma } from "../src/lib/prisma"
import { recordOfflinePayment, settlePaystackPayment, chargeWithPaystackFee } from "../src/lib/payments"
import { chargeCard, CardError, MAX_PIN_TRIES } from "../src/lib/wallet"
import { hostelFeePaid, feeApplies } from "../src/lib/invoices"
import { validWebhookSignature } from "../src/lib/paystack"
import { gradeFor, rankWithTies, scoreRow } from "../src/lib/grading"

if (process.env.NODE_ENV === "production") {
  console.error("check-money refuses to run with NODE_ENV=production.")
  process.exit(2)
}

let failures = 0
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) console.log(`  ✓ ${name}`)
  else {
    failures++
    console.error(`  ✗ ${name}`, detail ?? "")
  }
}

/** Answers Paystack's verify endpoint with whatever the current test wants. */
let paystackAnswer: { status: string; amount: number; currency?: string } = { status: "success", amount: 0 }
let verifyCalls = 0
process.env.PAYSTACK_SECRET_KEY = "sk_test_check_money"
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input)
  if (!url.includes("/transaction/verify/")) throw new Error(`Unexpected fetch ${url}`)
  verifyCalls++
  const reference = decodeURIComponent(url.split("/").pop()!)
  await new Promise((r) => setTimeout(r, 30))
  return new Response(
    JSON.stringify({
      status: true,
      data: {
        id: 1,
        reference,
        status: paystackAnswer.status,
        amount: paystackAnswer.amount,
        currency: paystackAnswer.currency ?? "NGN",
        fees: 1500,
        paid_at: new Date().toISOString(),
        channel: "card",
        gateway_response: "Approved",
        customer: { email: "check@gci.test" },
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  )
}) as typeof fetch

async function main() {
  const term = await prisma.term.findFirst({ where: { isCurrent: true } })
  const arm = await prisma.classArm.findFirst({ where: { level: "JSS1" } })
  if (!term || !arm) throw new Error("Seed the database first (npm run db:seed).")
  const operator = await prisma.user.findFirst({ where: { role: { in: ["SUPER_ADMIN", "BURSAR", "PRINCIPAL"] } } })
  if (!operator) throw new Error("No staff user to act as operator.")

  const tag = `CHK${Date.now().toString(36).toUpperCase()}`
  const student = await prisma.student.create({
    data: { admissionNo: `CHECK/${tag}`, firstName: "Check", lastName: tag, classArmId: arm.id, isBoarder: true },
  })
  const created: { items: string[] } = { items: [] }

  try {
    console.log("\nInvoices")
    const invoice = await prisma.invoice.create({
      data: {
        number: `INV-${tag}`,
        studentId: student.id,
        termId: term.id,
        totalKobo: 30_000_00,
        lines: {
          create: [
            { description: "Tuition", category: "TUITION", amountKobo: 10_000_00 },
            { description: "Boarding", category: "HOSTEL", amountKobo: 20_000_00 },
          ],
        },
      },
    })
    check("hostel checklist locked before payment", !(await hostelFeePaid(student.id, term.id)))
    await recordOfflinePayment({
      purpose: "INVOICE",
      channel: "CASH",
      amountKobo: 5_000_00,
      invoiceId: invoice.id,
      recordedById: operator.id,
    })
    let inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    check("part payment marks PART_PAID", inv.status === "PART_PAID" && inv.paidKobo === 5_000_00, inv)
    check("hostel still locked while hostel lines are not covered", !(await hostelFeePaid(student.id, term.id)))

    console.log("\nPaystack settlement")
    const ref = `PAY-${tag}`
    await prisma.payment.create({
      data: { reference: ref, purpose: "INVOICE", channel: "PAYSTACK", amountKobo: 25_000_00, invoiceId: invoice.id },
    })
    paystackAnswer = { status: "success", amount: 25_000_00 }
    // The callback page and the webhook land at the same moment.
    const results = await Promise.all([settlePaystackPayment(ref), settlePaystackPayment(ref), settlePaystackPayment(ref)])
    inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    check(
      "three simultaneous settles all report SUCCESS",
      results.every((r) => r.status === "SUCCESS"),
      results.map((r) => r.status)
    )
    check("the payment is credited exactly once", inv.paidKobo === 30_000_00 && inv.status === "PAID", inv)
    const calls = verifyCalls
    await settlePaystackPayment(ref)
    check("a settled payment is not verified again", verifyCalls === calls)
    check("hostel checklist opens once paid", await hostelFeePaid(student.id, term.id))

    const shortRef = `PAY-${tag}-SHORT`
    const order = await prisma.storeOrder.create({
      data: { number: `ORD-${tag}`, studentId: student.id, placedById: operator.id, totalKobo: 5_000_00 },
    })
    await prisma.payment.create({
      data: { reference: shortRef, purpose: "STORE_ORDER", channel: "PAYSTACK", amountKobo: 5_000_00, orderId: order.id },
    })
    paystackAnswer = { status: "success", amount: 4_000_00 }
    const short = await settlePaystackPayment(shortRef)
    const orderAfter = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })
    check("an underpaid charge is refused", short.status === "FAILED" && orderAfter.status === "PENDING_PAYMENT", { short, orderAfter })

    const feeRef = `PAY-${tag}-FEE`
    await prisma.payment.create({
      data: {
        reference: feeRef,
        purpose: "STORE_ORDER",
        channel: "PAYSTACK",
        amountKobo: 5_000_00,
        chargeKobo: chargeWithPaystackFee(5_000_00),
        orderId: order.id,
      },
    })
    paystackAnswer = { status: "success", amount: 5_000_00 }
    check("when the fee is passed on, paying only the base amount is refused", (await settlePaystackPayment(feeRef)).status === "FAILED")

    const abandonRef = `PAY-${tag}-ABANDON`
    await prisma.payment.create({
      data: { reference: abandonRef, purpose: "STORE_ORDER", channel: "PAYSTACK", amountKobo: 5_000_00, orderId: order.id },
    })
    paystackAnswer = { status: "abandoned", amount: 0 }
    await settlePaystackPayment(abandonRef)
    check(
      "an abandoned checkout is marked ABANDONED",
      (await prisma.payment.findUniqueOrThrow({ where: { reference: abandonRef } })).status === "ABANDONED"
    )

    check(
      "Paystack fee on ₦5,000 is ₦177.67 (1.5% + ₦100 on the grossed-up amount)",
      chargeWithPaystackFee(5_000_00) - 5_000_00 === 17_767,
      chargeWithPaystackFee(5_000_00)
    )
    check("Paystack fee is capped at ₦2,000", chargeWithPaystackFee(500_000_00) - 500_000_00 === 2_000_00)
    check("Paystack fee under ₦2,500 has no ₦100", chargeWithPaystackFee(1_000_00) - 1_000_00 === Math.ceil(1_000_00 / 0.985) - 1_000_00)

    const body = JSON.stringify({ event: "charge.success", data: { reference: ref } })
    const sig = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!).update(body).digest("hex")
    check("webhook with a valid signature is accepted", validWebhookSignature(body, sig))
    check("webhook with a tampered body is refused", !validWebhookSignature(body.replace(ref, "OTHER"), sig))
    check("webhook without a signature is refused", !validWebhookSignature(body, null))

    console.log("\nButtery card")
    const item = await prisma.butteryItem.create({ data: { name: `Check snack ${tag}`, priceKobo: 300_00, stock: 100 } })
    created.items.push(item.id)
    const wallet = await prisma.wallet.create({
      data: {
        studentId: student.id,
        cardNumber: `6209${Date.now().toString().slice(-8)}`,
        pinHash: await bcrypt.hash("4826", 4),
        balanceKobo: 1_000_00,
      },
    })
    const charge = () =>
      chargeCard({ cardNumber: wallet.cardNumber, pin: "4826", items: [{ itemId: item.id, qty: 1 }], operatorId: operator.id })
    const outcomes = await Promise.allSettled([charge(), charge(), charge(), charge(), charge()])
    const ok = outcomes.filter((o) => o.status === "fulfilled").length
    let w = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } })
    check("five simultaneous ₦300 charges on ₦1,000: exactly three go through", ok === 3 && w.balanceKobo === 100_00, {
      ok,
      balance: w.balanceKobo,
    })
    const stock = await prisma.butteryItem.findUniqueOrThrow({ where: { id: item.id } })
    check("stock falls only for charges that went through", stock.stock === 97, stock.stock)
    const txns = await prisma.walletTransaction.findMany({ where: { walletId: wallet.id }, orderBy: { createdAt: "asc" } })
    check("every purchase records the balance after it", txns.length === 3 && txns.at(-1)!.balanceAfterKobo === 100_00)

    // ₦900 is already spent today, so a ₦1,800 limit leaves room for three more ₦300 buys.
    await prisma.wallet.update({ where: { id: wallet.id }, data: { balanceKobo: 10_000_00, dailyLimitKobo: 1_800_00 } })
    await charge()
    await charge()
    await charge()
    const overLimit = await charge().then(
      () => null,
      (e) => e
    )
    check(
      "the daily limit stops the purchase that would pass it",
      overLimit instanceof CardError && /limit/i.test(overLimit.message),
      overLimit?.message
    )

    await prisma.wallet.update({ where: { id: wallet.id }, data: { dailyLimitKobo: null } })
    for (let i = 0; i < MAX_PIN_TRIES; i++)
      await chargeCard({ cardNumber: wallet.cardNumber, pin: "0000", items: [{ itemId: item.id, qty: 1 }], operatorId: operator.id }).catch(
        () => null
      )
    w = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } })
    check(`${MAX_PIN_TRIES} wrong PINs freeze the card`, w.isFrozen)
    const frozenTry = await charge().then(
      () => null,
      (e) => e
    )
    check("a frozen card cannot be charged, even with the right PIN", frozenTry instanceof CardError && /frozen/i.test(frozenTry.message))

    await recordOfflinePayment({
      purpose: "WALLET_TOPUP",
      channel: "CASH",
      amountKobo: 2_000_00,
      walletId: wallet.id,
      recordedById: operator.id,
    })
    const topped = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } })
    check("a cash top-up adds to the balance", topped.balanceKobo === w.balanceKobo + 2_000_00)

    console.log("\nFees and grading")
    check(
      "a boarders-only fee skips day students",
      !feeApplies({ levels: [], audience: "BOARDERS" }, { isBoarder: false, classArm: { level: "JSS1" } })
    )
    check(
      "an SSS3-only fee skips JSS1",
      !feeApplies({ levels: ["SSS3"], audience: "ALL" }, { isBoarder: true, classArm: { level: "JSS1" } })
    )
    check("75 is A1 in the senior school", gradeFor(75, "SSS2").grade === "A1")
    check("39 is F9 in the senior school", gradeFor(39, "SSS1").grade === "F9")
    check("70 is A in the junior school", gradeFor(70, "JSS3").grade === "A")
    const limits = { ca1Max: 20, ca2Max: 20, examMax: 60 }
    check("an exam mark over 60 is refused, not clamped", "error" in scoreRow({ ca1: 10, ca2: 10, exam: 90 }, limits, "JSS1"))
    const ranked = rankWithTies([{ average: 80 }, { average: 70 }, { average: 70 }, { average: 60 }])
    check(
      "tied averages share a position and the next is skipped (1, 2, 2, 4)",
      ranked.map((r) => r.position).join(",") === "1,2,2,4",
      ranked
    )
  } finally {
    await prisma.payment.deleteMany({ where: { reference: { contains: tag } } })
    await prisma.payment.deleteMany({ where: { OR: [{ invoice: { studentId: student.id } }, { wallet: { studentId: student.id } }] } })
    await prisma.student.delete({ where: { id: student.id } })
    await prisma.butteryItem.deleteMany({ where: { id: { in: created.items } } })
  }

  console.log(failures ? `\n✗ ${failures} check(s) failed` : "\n✓ All money checks passed")
  process.exit(failures ? 1 : 0)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
