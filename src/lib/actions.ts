import "server-only"
import { ZodError } from "zod"
import { Prisma } from "@prisma/client"
import { unstable_rethrow } from "next/navigation"
import type { ActionState } from "@/lib/action-state"
import { UserError } from "@/lib/errors"

export const ok = (message: string, data?: Record<string, unknown>): ActionState => ({ ok: true, message, at: Date.now(), data })
export const fail = (message: string): ActionState => ({ ok: false, message, at: Date.now() })

/**
 * Runs a form action and turns what can go wrong into a sentence for the person
 * at the form: a missing permission, a field that failed validation, a record
 * that already exists. Anything unexpected is logged in full and shown as a
 * plain apology, never as a stack trace.
 */
export async function runAction(work: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await work()
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof UserError) return fail(error.message)
    if (error instanceof ZodError) return fail(error.issues[0]?.message ?? "Please check the form.")
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        const target = (error.meta?.target as string[] | undefined)?.join(", ") ?? "that value"
        return fail(`A record with the same ${target} already exists.`)
      }
      if (error.code === "P2025") return fail("That record no longer exists. Refresh the page and try again.")
      if (error.code === "P2003") return fail("This record is still in use elsewhere, so it cannot be changed that way.")
    }
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code.startsWith("P1"))
    ) {
      console.error("[action] database unreachable", error)
      return fail("The portal cannot reach its database right now. Nothing was saved; please try again in a minute.")
    }
    // A reference the person can quote to support, matched to this log line.
    const ref = Math.random().toString(36).slice(2, 8).toUpperCase()
    console.error(`[action] failed ref=${ref}`, error)
    return fail(`Something went wrong and nothing was saved. Please try again. (Ref ${ref})`)
  }
}

/** FormData field as trimmed text, or undefined when empty. */
export function text(form: FormData, key: string) {
  const value = form.get(key)
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  return trimmed === "" ? undefined : trimmed
}
