import "server-only"
import type { TermName } from "@prisma/client"
import { prisma } from "@/lib/prisma"

const ORDER: TermName[] = ["FIRST", "SECOND", "THIRD"]

/**
 * Every term a student has a report card for, grouped by session, with each
 * subject's mark per term. Families see published reports only.
 */
export async function loadTranscript(studentId: string, publishedOnly: boolean) {
  const student = await prisma.student.findUnique({ where: { id: studentId }, include: { classArm: true, house: true } })
  if (!student) return null
  const reports = await prisma.termReport.findMany({
    where: { studentId, ...(publishedOnly ? { status: "PUBLISHED" } : {}) },
    include: { term: { include: { session: true } } },
  })
  const scores = reports.length
    ? await prisma.score.findMany({
        where: { studentId, termId: { in: reports.map((r) => r.termId) }, total: { not: null } },
        include: { subject: true },
      })
    : []

  const sessions = [...new Map(reports.map((r) => [r.term.sessionId, r.term.session])).values()].sort(
    (a, b) => (a.startsOn?.getTime() ?? 0) - (b.startsOn?.getTime() ?? 0) || a.name.localeCompare(b.name)
  )
  return {
    student,
    sessions: sessions.map((session) => {
      const terms = reports
        .filter((r) => r.term.sessionId === session.id)
        .sort((a, b) => ORDER.indexOf(a.term.name) - ORDER.indexOf(b.term.name))
      const subjectIds = [...new Set(scores.filter((s) => terms.some((t) => t.termId === s.termId)).map((s) => s.subjectId))]
      const subjects = subjectIds
        .map((id) => {
          const marks = ORDER.map((name) => {
            const term = terms.find((t) => t.term.name === name)
            const score = term ? scores.find((s) => s.termId === term.termId && s.subjectId === id) : undefined
            return score ? { total: score.total!, grade: score.grade } : null
          })
          const taken = marks.filter((m): m is { total: number; grade: string | null } => m !== null)
          return {
            name: scores.find((s) => s.subjectId === id)!.subject.name,
            marks,
            average: taken.length ? taken.reduce((n, m) => n + m.total, 0) / taken.length : null,
          }
        })
        .sort((a, b) => a.name.localeCompare(b.name))
      const third = terms.find((t) => t.term.name === "THIRD")
      return {
        session,
        className: terms[terms.length - 1]?.classArmName ?? "",
        terms: ORDER.map((name) => terms.find((t) => t.term.name === name) ?? null),
        subjects,
        cumulativeAverage: third?.cumulativeAverage ?? null,
        annualPosition: third?.annualPosition ?? null,
        promotion: third?.promotion ?? null,
      }
    }),
  }
}
