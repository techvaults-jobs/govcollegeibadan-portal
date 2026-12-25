import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache", Expires: "0" }
const DB_TIMEOUT_MS = 3000

/**
 * Railway's deploy health check. It asks the database for one row, so a server
 * that is up but cut off from its data reports 503 and the deploy is held back,
 * instead of sending parents to a portal that cannot take payments.
 */
export async function GET() {
  const start = Date.now()
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error("database timed out")), DB_TIMEOUT_MS)),
    ])
    return NextResponse.json(
      { status: "ok", database: "ok", dbMs: Date.now() - start, timestamp: new Date().toISOString(), service: "gci-portal" },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error("[health] database check failed", error)
    return NextResponse.json(
      { status: "degraded", database: "unreachable", timestamp: new Date().toISOString(), service: "gci-portal" },
      { status: 503, headers: NO_STORE }
    )
  }
}
