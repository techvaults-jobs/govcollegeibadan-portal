import "server-only"
import { prisma } from "@/lib/prisma"
import { rankWithTies } from "@/lib/grading"

/**
 * Works out every report card in a class for a term: total, average over the
 * subjects actually taken, and class position (ties shared). Comments, traits
 * and attendance already typed in are kept. A report already published keeps
 * its status, so fixing a late score does not take results away from parents.
 */
export async function compileClassReports(termId: string, classArmId: string) {
  const classArm = await prisma.classArm.findUniqueOrThrow({ where: { id: classArmId } })
  const students = await prisma.student.findMany({
    where: { classArmId, status: "ACTIVE" },
    select: { id: true, scores: { where: { termId, total: { not: null } }, select: { total: true } } },
  })

  const rows = students
    .filter((s) => s.scores.length > 0)
    .map((s) => {
      const totalScore = Math.round(s.scores.reduce((sum, row) => sum + (row.total ?? 0), 0) * 10) / 10
      return {
        studentId: s.id,
        totalScore,
        subjectsTaken: s.scores.length,
        average: Math.round((totalScore / s.scores.length) * 100) / 100,
      }
    })
  const ranked = rankWithTies(rows)

  await prisma.$transaction(
    ranked.map((row) =>
      prisma.termReport.upsert({
        where: { studentId_termId: { studentId: row.studentId, termId } },
        create: {
          studentId: row.studentId,
          termId,
          classArmName: classArm.name,
          totalScore: row.totalScore,
          average: row.average,
          subjectsTaken: row.subjectsTaken,
          position: row.position,
          classSize: ranked.length,
        },
        update: {
          classArmName: classArm.name,
          totalScore: row.totalScore,
          average: row.average,
          subjectsTaken: row.subjectsTaken,
          position: row.position,
          classSize: ranked.length,
        },
      })
    )
  )
  // Days present from the class register, where the form teacher has not typed a figure.
  const present = await prisma.attendance.groupBy({
    by: ["studentId"],
    where: { termId, studentId: { in: ranked.map((r) => r.studentId) }, status: { in: ["PRESENT", "LATE"] } },
    _count: true,
  })
  for (const row of present) {
    await prisma.termReport.updateMany({
      where: { studentId: row.studentId, termId, timesPresent: null },
      data: { timesPresent: row._count },
    })
  }
  return { compiled: ranked.length, withoutScores: students.length - ranked.length }
}

/** A short form-teacher remark from the average, as a starting point the teacher can rewrite. */
export function suggestedComment(average: number) {
  if (average >= 75) return "An outstanding result. Keep up the excellent work."
  if (average >= 65) return "A very good performance. Aim even higher next term."
  if (average >= 55) return "A good effort. More consistency will bring better results."
  if (average >= 45) return "A fair result. He needs to put in more effort."
  return "He must work much harder and seek help in weak subjects."
}
