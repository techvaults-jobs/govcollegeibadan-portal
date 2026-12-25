import { headers } from "next/headers"
import type { AuditAction } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/** The caller's address and browser, when there is a request to read them from. */
export async function requestContext() {
  try {
    const h = await headers()
    const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim()
    return { ip: forwarded || h.get("x-real-ip") || null, userAgent: h.get("user-agent")?.slice(0, 300) || null }
  } catch {
    // Outside a request (seed, scripts, webhook retries run by a worker).
    return { ip: null, userAgent: null }
  }
}

type AuditInput = {
  userId: string | null
  action: AuditAction
  entityType: string
  entityId?: string | null
  detail?: unknown
  success?: boolean
}

/**
 * Who did what. Best effort: a failed audit write is logged but never undoes
 * the work it describes, or a slow database could refuse a parent's payment.
 */
export async function writeAudit(input: AuditInput) {
  try {
    const ctx = await requestContext()
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        detail: input.detail == null ? null : typeof input.detail === "string" ? input.detail : JSON.stringify(input.detail),
        success: input.success ?? true,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
      },
    })
  } catch (error) {
    console.error("[audit] write failed", error)
  }
}
