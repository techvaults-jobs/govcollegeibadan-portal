"use client"

import { useState } from "react"
import type { ClassLevel } from "@prisma/client"
import { scoreRow, type ScoreLimits } from "@/lib/grading"
import { saveScores } from "@/app/actions/results"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { cn } from "@/lib/utils"

type Row = { id: string; name: string; admissionNo: string; ca1: number | null; ca2: number | null; exam: number | null }

/**
 * The score sheet a teacher fills in. Totals and grades show as they type, and
 * a mark over the limit turns red before it is ever sent; the server checks
 * every mark again on save.
 */
export function ScoreSheet({
  rows,
  limits,
  level,
  classArmId,
  subjectId,
  termId,
  readOnly,
}: {
  rows: Row[]
  limits: ScoreLimits
  level: ClassLevel
  classArmId: string
  subjectId: string
  termId: string
  readOnly: boolean
}) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      rows.map((r) => [r.id, { ca1: r.ca1?.toString() ?? "", ca2: r.ca2?.toString() ?? "", exam: r.exam?.toString() ?? "" }])
    )
  )
  const set = (id: string, key: "ca1" | "ca2" | "exam", value: string) => setValues((v) => ({ ...v, [id]: { ...v[id], [key]: value } }))
  const parse = (s: string) => (s.trim() === "" ? null : Number(s))

  return (
    <ActionForm action={saveScores}>
      <input type="hidden" name="classArmId" value={classArmId} />
      <input type="hidden" name="subjectId" value={subjectId} />
      <input type="hidden" name="termId" value={termId} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-navy text-white">
            <tr>
              <th className="px-3 py-2 text-left">#</th>
              <th className="px-3 py-2 text-left">Student</th>
              <th className="px-2 py-2 text-center">1st CA ({limits.ca1Max})</th>
              <th className="px-2 py-2 text-center">2nd CA ({limits.ca2Max})</th>
              <th className="px-2 py-2 text-center">Exam ({limits.examMax})</th>
              <th className="px-3 py-2 text-center">Total</th>
              <th className="px-3 py-2 text-center">Grade</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const v = values[row.id]
              const result = scoreRow({ ca1: parse(v.ca1), ca2: parse(v.ca2), exam: parse(v.exam) }, limits, level)
              const bad = "error" in result
              const cell = (key: "ca1" | "ca2" | "exam", max: number) => {
                const n = parse(v[key])
                const over = n !== null && (!Number.isFinite(n) || n < 0 || n > max)
                return (
                  <td className="px-2 py-1.5 text-center">
                    <input
                      name={`${key}_${row.id}`}
                      value={v[key]}
                      onChange={(e) => set(row.id, key, e.target.value)}
                      inputMode="decimal"
                      disabled={readOnly}
                      aria-label={`${row.name} ${key}`}
                      aria-invalid={over}
                      className={cn(
                        "h-9 w-16 rounded border border-input bg-card text-center focus:border-secondary focus:outline-none focus:ring-2 focus:ring-ring/20",
                        over && "border-destructive bg-red-50 text-destructive"
                      )}
                    />
                  </td>
                )
              }
              return (
                <tr key={row.id} className={cn("border-b", i % 2 && "bg-muted/30")}>
                  <td className="px-3 py-1.5 text-muted-foreground">{i + 1}</td>
                  <td className="px-3 py-1.5">
                    <p className="font-medium">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.admissionNo}</p>
                  </td>
                  {cell("ca1", limits.ca1Max)}
                  {cell("ca2", limits.ca2Max)}
                  {cell("exam", limits.examMax)}
                  <td className="px-3 py-1.5 text-center font-semibold">{bad ? "—" : (result.total ?? "")}</td>
                  <td
                    className={cn(
                      "px-3 py-1.5 text-center font-bold",
                      !bad && result.grade?.startsWith("F") ? "text-destructive" : "text-navy"
                    )}
                  >
                    {bad ? "!" : (result.grade ?? "")}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!readOnly ? (
        <div className="flex items-center justify-between gap-3 border-t p-4">
          <p className="text-xs text-muted-foreground">Leave all three boxes empty for a student who does not take this subject.</p>
          <SubmitButton pendingText="Saving scores…">Save scores</SubmitButton>
        </div>
      ) : null}
    </ActionForm>
  )
}
