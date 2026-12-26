import "server-only"
import { prisma } from "@/lib/prisma"
import { rankWithTies } from "@/lib/grading"

/**
 * Everything a printed report card needs, including each subject's class
 * average, highest and lowest marks and the student's position in it, worked
 * out among the students in the same class that term.
 */
export async function loadReportCard(studentId: string, termId: string) {
  const report = await prisma.termReport.findUnique({
    where: { studentId_termId: { studentId, termId } },
    include: {
      student: { include: { classArm: { include: { formTeacher: { include: { user: true } } } }, house: true } },
      term: { include: { session: true } },
    },
  })
  if (!report) return null

  const classmates = await prisma.termReport.findMany({ where: { termId, classArmName: report.classArmName }, select: { studentId: true } })
  const classmateIds = classmates.map((c) => c.studentId)
  const [mine, all] = await Promise.all([
    prisma.score.findMany({
      where: { studentId, termId, total: { not: null } },
      include: { subject: true },
      orderBy: { subject: { name: "asc" } },
    }),
    prisma.score.findMany({
      where: { termId, studentId: { in: classmateIds }, total: { not: null } },
      select: { studentId: true, subjectId: true, total: true },
    }),
  ])

  const subjects = mine.map((score) => {
    const peers = all.filter((s) => s.subjectId === score.subjectId)
    const totals = peers.map((p) => p.total ?? 0)
    const ranked = rankWithTies(peers.map((p) => ({ studentId: p.studentId, average: p.total ?? 0 })))
    return {
      ...score,
      classAverage: totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0,
      highest: Math.max(...totals),
      lowest: Math.min(...totals),
      position: ranked.find((r) => r.studentId === studentId)?.position ?? null,
      takers: totals.length,
    }
  })

  // Third term: each subject's first- and second-term totals, for the cumulative columns.
  let earlier: { first: Map<string, number>; second: Map<string, number> } | null = null
  if (report.term.name === "THIRD") {
    const past = await prisma.score.findMany({
      where: { studentId, total: { not: null }, term: { sessionId: report.term.sessionId, name: { in: ["FIRST", "SECOND"] } } },
      select: { subjectId: true, total: true, term: { select: { name: true } } },
    })
    earlier = {
      first: new Map(past.filter((p) => p.term.name === "FIRST").map((p) => [p.subjectId, p.total ?? 0])),
      second: new Map(past.filter((p) => p.term.name === "SECOND").map((p) => [p.subjectId, p.total ?? 0])),
    }
  }
  const withHistory = subjects.map((s) => {
    if (!earlier) return { ...s, firstTerm: null, secondTerm: null, cumulative: null }
    const firstTerm = earlier.first.get(s.subjectId) ?? null
    const secondTerm = earlier.second.get(s.subjectId) ?? null
    const marks = [firstTerm, secondTerm, s.total].filter((m): m is number => m != null)
    return { ...s, firstTerm, secondTerm, cumulative: marks.reduce((a, b) => a + b, 0) / marks.length }
  })
  const conduct = await prisma.conductRecord.groupBy({ by: ["kind"], where: { studentId, termId }, _count: true })
  const conductSummary = {
    merits: conduct.find((c) => c.kind === "MERIT")?._count ?? 0,
    incidents: conduct.find((c) => c.kind === "INCIDENT")?._count ?? 0,
  }
  return { report, subjects: withHistory, cumulative: earlier !== null, conduct: conductSummary }
}

export type ReportCardData = NonNullable<Awaited<ReturnType<typeof loadReportCard>>>
