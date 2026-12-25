import { cache } from "react"
import type { TermName } from "@prisma/client"
import { prisma } from "@/lib/prisma"

export const TERM_LABELS: Record<TermName, string> = { FIRST: "First Term", SECOND: "Second Term", THIRD: "Third Term" }

export function termLabel(term: { name: TermName; session: { name: string } }) {
  return `${TERM_LABELS[term.name]}, ${term.session.name}`
}

/** The term marked current. Fees, scores, hostel and checklists all default to it. */
export const getCurrentTerm = cache(async () => {
  return prisma.term.findFirst({ where: { isCurrent: true }, include: { session: true } })
})

export async function listTerms() {
  return prisma.term.findMany({
    include: { session: true },
    orderBy: [{ session: { name: "desc" } }, { name: "desc" }],
  })
}

export const getSettings = cache(async () => {
  return prisma.schoolSetting.upsert({ where: { id: "school" }, create: { id: "school" }, update: {} })
})
