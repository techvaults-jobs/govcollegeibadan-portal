import { PrismaClient } from "@prisma/client"

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    // Generating a term's invoices for the whole school, or settling a payment
    // that touches an invoice and its lines, can outlast Prisma's 5s default on
    // a busy database.
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma
