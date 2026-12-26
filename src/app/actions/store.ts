"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import type { ClassLevel } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertCapability, ActionError, canSeeStudent, getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { runAction, ok, fail, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { naira, toKobo } from "@/lib/utils"
import { docNumber } from "@/lib/doc-number"
import { startCheckout } from "@/lib/checkout"
import { paystackConfigured } from "@/lib/paystack"
import { recordOfflinePayment } from "@/lib/payments"
import { writeAudit } from "@/lib/audit"
import { notifyFamilies } from "@/lib/notify"
import { CLASS_LEVELS, PRODUCT_CATEGORIES } from "@/lib/options"

const productSchema = z.object({
  name: z.string().min(2, "Name the product").max(120),
  sku: z
    .string()
    .min(2, "Give it a short code")
    .max(30)
    .transform((s) => s.toUpperCase().replace(/\s+/g, "-")),
  category: z.enum(PRODUCT_CATEGORIES),
  stock: z.coerce.number().int().min(0),
})

export async function createProduct(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("store.manage")
    const data = productSchema.parse({
      name: text(form, "name"),
      sku: text(form, "sku"),
      category: form.get("category"),
      stock: form.get("stock") || 0,
    })
    const priceKobo = toKobo(form.get("price"))
    if (!priceKobo) return fail("Enter the price in naira")
    const sizes = (text(form, "sizes") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    const levels = form
      .getAll("levels")
      .map(String)
      .filter((l): l is ClassLevel => (CLASS_LEVELS as readonly string[]).includes(l))
    const product = await prisma.product.create({ data: { ...data, priceKobo, sizes, levels, description: text(form, "description") } })
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Product",
      entityId: product.id,
      detail: { name: product.name, priceKobo },
    })
    revalidatePath("/store/products")
    return ok(`${product.name} added to the store.`)
  })
}

export async function updateProduct(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("store.manage")
    const id = String(form.get("id"))
    const priceKobo = toKobo(form.get("price"))
    const addStock = Number(form.get("addStock") || 0)
    if (!priceKobo) return fail("Enter a valid price")
    if (!Number.isInteger(addStock)) return fail("Stock to add must be a whole number")
    const product = await prisma.product.update({
      where: { id },
      data: { priceKobo, stock: { increment: addStock }, isActive: form.get("isActive") === "on" },
    })
    await writeAudit({
      userId: user.id,
      action: "UPDATE",
      entityType: "Product",
      entityId: id,
      detail: { priceKobo, addStock, isActive: product.isActive },
    })
    revalidatePath("/store/products")
    return ok(`${product.name} updated. ${product.stock} in stock.`)
  })
}

const cartSchema = z
  .array(z.object({ productId: z.string(), size: z.string().optional(), qty: z.number().int().min(1).max(20) }))
  .min(1, "Your cart is empty")
  .max(30)

/** A parent orders for one child. Prices come from the database, never from the browser. */
export async function placeOrder(_: ActionState, form: FormData): Promise<ActionState> {
  let checkoutUrl: string | null = null
  const state = await runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const studentId = String(form.get("studentId"))
    if (!(await canSeeStudent(user, studentId))) throw new ActionError("You cannot order for this student.")
    const cart = cartSchema.parse(JSON.parse(String(form.get("cart") || "[]")))

    const products = await prisma.product.findMany({ where: { id: { in: cart.map((c) => c.productId) }, isActive: true } })
    const lines = cart.map((line) => {
      const product = products.find((p) => p.id === line.productId)
      if (!product) throw new ActionError("An item in your cart is no longer sold. Please refresh.")
      if (product.sizes.length && (!line.size || !product.sizes.includes(line.size)))
        throw new ActionError(`Choose a size for ${product.name}.`)
      if (product.stock < line.qty) throw new ActionError(`Only ${product.stock} ${product.name} left.`)
      return {
        productId: product.id,
        quantity: line.qty,
        size: product.sizes.length ? line.size : null,
        unitPriceKobo: product.priceKobo,
        name: product.name,
      }
    })
    const totalKobo = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceKobo, 0)
    const order = await prisma.storeOrder.create({
      data: {
        number: docNumber("ORD"),
        studentId,
        placedById: user.id,
        totalKobo,
        items: { create: lines.map(({ name: _name, ...l }) => l) },
      },
    })
    if (!paystackConfigured()) return ok(`Order ${order.number} placed (${naira(totalKobo)}). Pay at the bursary to confirm it.`)
    checkoutUrl = await startCheckout({
      user,
      purpose: "STORE_ORDER",
      amountKobo: totalKobo,
      link: { orderId: order.id },
      label: `School store order ${order.number}`,
    })
    return ok("Taking you to Paystack…")
  })
  if (checkoutUrl) redirect(checkoutUrl)
  return state
}

export async function payOrderOnline(_: ActionState, form: FormData): Promise<ActionState> {
  let checkoutUrl: string | null = null
  const state = await runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { id: String(form.get("orderId")) } })
    if (!(await canSeeStudent(user, order.studentId))) throw new ActionError("This is not your order.")
    if (order.status !== "PENDING_PAYMENT") return fail("This order is not waiting for payment.")
    checkoutUrl = await startCheckout({
      user,
      purpose: "STORE_ORDER",
      amountKobo: order.totalKobo,
      link: { orderId: order.id },
      label: `School store order ${order.number}`,
    })
    return ok("Taking you to Paystack…")
  })
  if (checkoutUrl) redirect(checkoutUrl)
  return state
}

export async function cancelOrder(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user) throw new ActionError("Please sign in again.")
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { id: String(form.get("orderId")) } })
    if (!can(user.role, "store.manage") && !(await canSeeStudent(user, order.studentId))) throw new ActionError("This is not your order.")
    const done = await prisma.storeOrder.updateMany({ where: { id: order.id, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } })
    if (done.count === 0) return fail("Only an unpaid order can be cancelled.")
    revalidatePath("/my/orders")
    revalidatePath("/store/orders")
    return ok(`Order ${order.number} cancelled.`)
  })
}

/** Store keeper moves a paid order along: packed and ready, then handed over. */
export async function advanceOrder(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("store.manage")
    const id = String(form.get("orderId"))
    const to = z.enum(["READY", "COLLECTED"]).parse(form.get("to"))
    const from = to === "READY" ? "PAID" : "READY"
    const done = await prisma.storeOrder.updateMany({
      where: { id, status: from },
      data: { status: to, ...(to === "COLLECTED" ? { collectedAt: new Date(), handedById: user.id } : {}) },
    })
    if (done.count === 0) return fail(`The order must be ${from.toLowerCase()} first.`)
    if (to === "READY") {
      const order = await prisma.storeOrder.findUniqueOrThrow({ where: { id } })
      await notifyFamilies([order.studentId], {
        title: `Store order ${order.number} is ready`,
        message: "It is packed and waiting at the school store for collection.",
        actionUrl: "/my/orders",
      })
    }
    await writeAudit({ userId: user.id, action: "UPDATE", entityType: "StoreOrder", entityId: id, detail: { to } })
    revalidatePath("/store/orders")
    return ok(to === "READY" ? "Marked ready for collection." : "Marked collected.")
  })
}

export async function recordOrderPayment(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser()
    if (!user || !(can(user.role, "payments.record") || can(user.role, "store.manage")))
      throw new ActionError("You do not have permission to do that.")
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { id: String(form.get("orderId")) } })
    if (order.status !== "PENDING_PAYMENT") return fail("This order is already paid or cancelled.")
    const channel = z.enum(["CASH", "POS", "BANK_TRANSFER"]).parse(form.get("channel"))
    await recordOfflinePayment({
      purpose: "STORE_ORDER",
      channel,
      amountKobo: order.totalKobo,
      orderId: order.id,
      recordedById: user.id,
      note: text(form, "note"),
    })
    revalidatePath("/store/orders")
    return ok(`${naira(order.totalKobo)} recorded for ${order.number}.`)
  })
}
