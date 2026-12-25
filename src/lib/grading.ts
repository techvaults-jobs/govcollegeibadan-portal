import type { ClassLevel } from "@prisma/client"

type Band = { min: number; grade: string; remark: string }

/** WAEC/NECO bands, used for the senior school (SSS 1–3). */
const SENIOR_BANDS: Band[] = [
  { min: 75, grade: "A1", remark: "Excellent" },
  { min: 70, grade: "B2", remark: "Very Good" },
  { min: 65, grade: "B3", remark: "Good" },
  { min: 60, grade: "C4", remark: "Credit" },
  { min: 55, grade: "C5", remark: "Credit" },
  { min: 50, grade: "C6", remark: "Credit" },
  { min: 45, grade: "D7", remark: "Pass" },
  { min: 40, grade: "E8", remark: "Pass" },
  { min: 0, grade: "F9", remark: "Fail" },
]

/** BECE-style bands for the junior schools (JSS 1–3). */
const JUNIOR_BANDS: Band[] = [
  { min: 70, grade: "A", remark: "Distinction" },
  { min: 60, grade: "B", remark: "Very Good" },
  { min: 50, grade: "C", remark: "Credit" },
  { min: 45, grade: "D", remark: "Pass" },
  { min: 40, grade: "E", remark: "Fair" },
  { min: 0, grade: "F", remark: "Fail" },
]

export const isSenior = (level: ClassLevel) => level.startsWith("SSS")

export function gradeBands(level: ClassLevel) {
  return isSenior(level) ? SENIOR_BANDS : JUNIOR_BANDS
}

export function gradeFor(total: number, level: ClassLevel) {
  const band = gradeBands(level).find((b) => total >= b.min) ?? gradeBands(level).at(-1)!
  return { grade: band.grade, remark: band.remark }
}

export type ScoreLimits = { ca1Max: number; ca2Max: number; examMax: number }

/**
 * Checks one row of marks against the limits and works out the total and grade.
 * Returns an error message instead of clamping, so a typo (a 9 typed as 90) is
 * caught at entry rather than quietly saved as full marks.
 */
export function scoreRow(input: { ca1: number | null; ca2: number | null; exam: number | null }, limits: ScoreLimits, level: ClassLevel) {
  const checks: [string, number | null, number][] = [
    ["1st CA", input.ca1, limits.ca1Max],
    ["2nd CA", input.ca2, limits.ca2Max],
    ["Exam", input.exam, limits.examMax],
  ]
  for (const [label, value, max] of checks) {
    if (value == null) continue
    if (!Number.isFinite(value) || value < 0 || value > max) return { error: `${label} must be between 0 and ${max}` } as const
  }
  const entered = [input.ca1, input.ca2, input.exam].filter((v): v is number => v != null)
  if (entered.length === 0) return { total: null, grade: null, remark: null } as const
  const total = Math.round(entered.reduce((sum, v) => sum + v, 0) * 10) / 10
  const { grade, remark } = gradeFor(total, level)
  return { total, grade, remark } as const
}

/**
 * Class positions with ties shared, as schools write them: two students on the
 * same average are both 3rd, and the next is 5th.
 */
export function rankWithTies<T extends { average: number }>(rows: T[]): (T & { position: number })[] {
  const sorted = [...rows].sort((a, b) => b.average - a.average)
  let lastAverage: number | null = null
  let lastPosition = 0
  return sorted.map((row, index) => {
    const position = lastAverage !== null && Math.abs(row.average - lastAverage) < 0.005 ? lastPosition : index + 1
    lastAverage = row.average
    lastPosition = position
    return { ...row, position }
  })
}
