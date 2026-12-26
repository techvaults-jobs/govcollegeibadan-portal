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
import { recordOfflinePayment, settlePaystackPayment, chargeWithPaystackFee, reversePayment, invoiceStatusFor } from "../src/lib/payments"
import { chargeCard, CardError, MAX_PIN_TRIES } from "../src/lib/wallet"
import { hostelFeePaid, feeApplies, adjustInvoice, removeAdjustment } from "../src/lib/invoices"
import { validWebhookSignature } from "../src/lib/paystack"
import { gradeFor, rankWithTies, scoreRow } from "../src/lib/grading"
import { saveClassTimetable } from "../src/lib/timetable"
import { isOverdue, workingDays } from "../src/lib/utils"
import { suggestedPromotion } from "../src/lib/reports"
import { decodePhoto } from "../src/lib/photos"
import { issueBook, MAX_LOANS } from "../src/lib/library"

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
  const created: {
    items: string[]
    products: string[]
    books: string[]
    students: string[]
    timetable?: { userId: string; subjectId: string; armIds: string[] }
  } = { items: [], products: [], books: [], students: [] }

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

    console.log("\nDiscounts and charges")
    // The invoice is fully paid: ₦30,000 of ₦30,000.
    const refused = async (work: Promise<unknown>) =>
      work.then(
        () => null,
        (e: Error) => e.message
      )
    const adj = (kind: "DISCOUNT" | "CHARGE", category: "TUITION" | "HOSTEL" | "OTHER", amountKobo: number) =>
      adjustInvoice({ invoiceId: invoice.id, kind, category, amountKobo, description: `${kind} ${tag}`, addedById: operator.id })
    check("a discount below what is already paid is refused", (await refused(adj("DISCOUNT", "TUITION", 1_000_00))) !== null)
    const extra = await adj("CHARGE", "OTHER", 2_000_00)
    inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    check("an extra charge raises the total and reopens the invoice", inv.totalKobo === 32_000_00 && inv.status === "PART_PAID", inv)
    check("a discount larger than the item it reduces is refused", (await refused(adj("DISCOUNT", "TUITION", 10_500_00))) !== null)
    await adj("DISCOUNT", "TUITION", 1_500_00)
    // ₦500 still owed; two bursary staff each try a ₦400 discount at once.
    const both = await Promise.allSettled([adj("DISCOUNT", "TUITION", 400_00), adj("DISCOUNT", "TUITION", 400_00)])
    inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    check(
      "two simultaneous discounts cannot push the invoice below what is paid",
      both.filter((r) => r.status === "fulfilled").length === 1 && inv.totalKobo === 30_100_00 && inv.paidKobo === 30_000_00,
      { both: both.map((r) => r.status), inv }
    )
    check("removing a charge that paid money depends on is refused", (await refused(removeAdjustment(extra.line.id))) !== null)
    check("a full scholarship counts as paid", invoiceStatusFor(0, 0) === "PAID")

    console.log("\nReversals")
    const cash = await prisma.payment.findFirstOrThrow({ where: { invoiceId: invoice.id, channel: "CASH", status: "SUCCESS" } })
    await reversePayment({ paymentId: cash.id, reason: "Check: keyed twice", reversedById: operator.id })
    inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    check("reversing a fees payment takes it off the invoice", inv.paidKobo === 25_000_00 && inv.status === "PART_PAID", inv)
    check(
      "a payment cannot be reversed twice",
      (await refused(reversePayment({ paymentId: cash.id, reason: "again", reversedById: operator.id }))) !== null
    )
    const reversedCash = await prisma.payment.findUniqueOrThrow({ where: { id: cash.id } })
    check(
      "the reversed payment stays on record, marked REVERSED",
      reversedCash.status === "REVERSED" && reversedCash.reversalReason === "Check: keyed twice"
    )

    const product = await prisma.product.create({
      data: { name: `Check ${tag}`, sku: `SKU-${tag}`, category: "OTHER", priceKobo: 1_000_00, stock: 10 },
    })
    created.products.push(product.id)
    const paidOrder = await prisma.storeOrder.create({
      data: {
        number: `ORD-${tag}-R`,
        studentId: student.id,
        placedById: operator.id,
        totalKobo: 2_000_00,
        items: { create: { productId: product.id, quantity: 2, unitPriceKobo: 1_000_00 } },
      },
    })
    const orderPayment = await recordOfflinePayment({
      purpose: "STORE_ORDER",
      channel: "POS",
      amountKobo: 2_000_00,
      orderId: paidOrder.id,
      recordedById: operator.id,
    })
    await reversePayment({ paymentId: orderPayment.id, reason: "Check: wrong student", reversedById: operator.id })
    const [reopened, restocked] = await Promise.all([
      prisma.storeOrder.findUniqueOrThrow({ where: { id: paidOrder.id } }),
      prisma.product.findUniqueOrThrow({ where: { id: product.id } }),
    ])
    check("reversing an order payment reopens the order and restocks it", reopened.status === "PENDING_PAYMENT" && restocked.stock === 10, {
      reopened,
      restocked,
    })

    const topUp = await recordOfflinePayment({
      purpose: "WALLET_TOPUP",
      channel: "CASH",
      amountKobo: 1_000_00,
      walletId: wallet.id,
      recordedById: operator.id,
    })
    await prisma.wallet.update({ where: { id: wallet.id }, data: { balanceKobo: 50_00 } }) // most of it spent
    const spent = await refused(reversePayment({ paymentId: topUp.id, reason: "Check: bounced", reversedById: operator.id }))
    const [afterSpent, topUpAfter] = await Promise.all([
      prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } }),
      prisma.payment.findUniqueOrThrow({ where: { id: topUp.id } }),
    ])
    check(
      "a top-up already spent cannot be reversed, and nothing changes",
      spent !== null && afterSpent.balanceKobo === 50_00 && topUpAfter.status === "SUCCESS",
      { spent, afterSpent, status: topUpAfter.status }
    )
    await prisma.wallet.update({ where: { id: wallet.id }, data: { balanceKobo: 1_500_00 } })
    await reversePayment({ paymentId: topUp.id, reason: "Check: bounced", reversedById: operator.id })
    const afterReversal = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } })
    const reversalTxn = await prisma.walletTransaction.findUnique({ where: { reference: `REVERSAL-${topUp.reference}` } })
    check(
      "reversing a top-up takes it off the card and records it",
      afterReversal.balanceKobo === 500_00 && reversalTxn?.amountKobo === -1_000_00 && reversalTxn.balanceAfterKobo === 500_00,
      { afterReversal, reversalTxn }
    )

    console.log("\nTimetable")
    const tTeacher = await prisma.user.create({
      data: { email: `${tag.toLowerCase()}@check.test`, name: `Check ${tag}`, role: "TEACHER", password: "x" },
    })
    const tStaff = await prisma.staff.create({ data: { userId: tTeacher.id, staffNo: `CHK/${tag}` } })
    const tSubject = await prisma.subject.create({ data: { name: `Check ${tag}`, code: tag, forJunior: true, forSenior: false } })
    const [armA, armB] = await Promise.all(
      ["1", "2"].map((n) => prisma.classArm.create({ data: { name: `Check ${tag}${n}`, level: "JSS1", arm: `${tag}${n}`, unit: "JSS_I" } }))
    )
    created.timetable = { userId: tTeacher.id, subjectId: tSubject.id, armIds: [armA.id, armB.id] }
    const [offerA, offerB] = await Promise.all(
      [armA, armB].map((a) => prisma.classSubject.create({ data: { classArmId: a.id, subjectId: tSubject.id, teacherId: tStaff.id } }))
    )
    const lesson = await prisma.period.findFirst({ where: { isBreak: false } })
    const rest = await prisma.period.findFirst({ where: { isBreak: true } })
    if (lesson) {
      await saveClassTimetable(armA.id, [{ day: "MON", periodId: lesson.id, classSubjectId: offerA.id }])
      const clash = await refused(saveClassTimetable(armB.id, [{ day: "MON", periodId: lesson.id, classSubjectId: offerB.id }]))
      check("a teacher cannot be timetabled in two classes in the same period", clash !== null && /clash/i.test(clash), clash)
      check("a refused timetable saves nothing", (await prisma.timetableSlot.count({ where: { classArmId: armB.id } })) === 0)
      await saveClassTimetable(armB.id, [{ day: "TUE", periodId: lesson.id, classSubjectId: offerB.id }])
      check("the same teacher in another period is fine", (await prisma.timetableSlot.count({ where: { classArmId: armB.id } })) === 1)
      check(
        "a subject the class does not take is refused",
        (await refused(saveClassTimetable(armB.id, [{ day: "WED", periodId: lesson.id, classSubjectId: offerA.id }]))) !== null
      )
    }
    if (rest) {
      check(
        "a lesson in a break is refused",
        (await refused(saveClassTimetable(armA.id, [{ day: "MON", periodId: rest.id, classSubjectId: offerA.id }]))) !== null
      )
    }

    console.log("\nDue dates")
    const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
    const at = new Date("2027-01-16T10:00:00+01:00") // 16 January in Lagos
    check("owed after the due date is overdue", isOverdue({ status: "PART_PAID", dueDate: day("2027-01-15") }, at))
    check("owed on the due date itself is not yet overdue", !isOverdue({ status: "UNPAID", dueDate: day("2027-01-16") }, at))
    check("a paid invoice is never overdue", !isOverdue({ status: "PAID", dueDate: day("2027-01-01") }, at))
    check("no due date means never overdue", !isOverdue({ status: "UNPAID", dueDate: null }, at))
    check(
      "just after midnight in Lagos counts as the new day",
      isOverdue({ status: "UNPAID", dueDate: day("2027-01-15") }, new Date("2027-01-15T23:30:00Z"))
    )

    console.log("\nPromotion")
    check("a cumulative average of 50 is promoted", suggestedPromotion(50, "JSS2") === "PROMOTED")
    check("45 is promoted on trial", suggestedPromotion(45, "SSS1") === "PROMOTED_ON_TRIAL")
    check("39.9 repeats the class", suggestedPromotion(39.9, "JSS1") === "REPEAT")
    check("SSS 3 graduates whatever the average", suggestedPromotion(20, "SSS3") === "GRADUATING")

    console.log("\nPhotos")
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(5000, 1)])
    check("a small JPEG is accepted", decodePhoto(`data:image/jpeg;base64,${jpeg.toString("base64")}`).length === jpeg.length)
    check(
      "a file that is not a JPEG is refused",
      (await refused(Promise.resolve().then(() => decodePhoto(`data:image/jpeg;base64,${Buffer.alloc(5000, 7).toString("base64")}`)))) !==
        null
    )
    check(
      "a large file is refused",
      (await refused(
        Promise.resolve().then(() =>
          decodePhoto(`data:image/jpeg;base64,${Buffer.concat([jpeg, Buffer.alloc(300_000)]).toString("base64")}`)
        )
      )) !== null
    )
    check(
      "anything but image/jpeg is refused",
      (await refused(Promise.resolve().then(() => decodePhoto("data:image/svg+xml;base64,PHN2Zz4=")))) !== null
    )

    console.log("\nLeave")
    const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
    check("Monday to Friday is five working days", workingDays(d("2027-01-04"), d("2027-01-08")) === 5)
    check("a weekend alone is no working days", workingDays(d("2027-01-09"), d("2027-01-10")) === 0)
    check("Friday to Monday is two working days", workingDays(d("2027-01-08"), d("2027-01-11")) === 2)

    console.log("\nLibrary")
    const book = await prisma.book.create({ data: { title: `Check ${tag}`, copies: 1 } })
    created.books.push(book.id)
    const reader2 = await prisma.student.create({ data: { admissionNo: `CHECK/${tag}/2`, firstName: "Reader", lastName: tag } })
    created.students.push(reader2.id)
    const due = new Date(Date.now() + 7 * 86_400_000)
    const lends = await Promise.allSettled([
      issueBook({ bookId: book.id, studentId: student.id, dueOn: due, issuedById: operator.id }),
      issueBook({ bookId: book.id, studentId: reader2.id, dueOn: due, issuedById: operator.id }),
    ])
    check(
      "two librarians lending the last copy at once: only one loan is made",
      lends.filter((r) => r.status === "fulfilled").length === 1,
      lends.map((r) => r.status)
    )
    const more = await Promise.all([1, 2, 3].map((n) => prisma.book.create({ data: { title: `Check ${tag} ${n}`, copies: 5 } })))
    created.books.push(...more.map((b) => b.id))
    const holder = (await prisma.bookLoan.findFirstOrThrow({ where: { bookId: book.id } })).studentId
    await issueBook({ bookId: more[0].id, studentId: holder, dueOn: due, issuedById: operator.id })
    await issueBook({ bookId: more[1].id, studentId: holder, dueOn: due, issuedById: operator.id })
    check(
      `a student cannot have more than ${MAX_LOANS} books out`,
      (await refused(issueBook({ bookId: more[2].id, studentId: holder, dueOn: due, issuedById: operator.id }))) !== null
    )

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
    await prisma.payment.deleteMany({
      where: { OR: [{ invoice: { studentId: student.id } }, { wallet: { studentId: student.id } }, { order: { studentId: student.id } }] },
    })
    await prisma.student.delete({ where: { id: student.id } })
    await prisma.student.deleteMany({ where: { id: { in: created.students } } })
    await prisma.book.deleteMany({ where: { id: { in: created.books } } })
    await prisma.product.deleteMany({ where: { id: { in: created.products } } })
    if (created.timetable) {
      await prisma.classArm.deleteMany({ where: { id: { in: created.timetable.armIds } } })
      await prisma.subject.delete({ where: { id: created.timetable.subjectId } })
      await prisma.user.delete({ where: { id: created.timetable.userId } })
    }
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
