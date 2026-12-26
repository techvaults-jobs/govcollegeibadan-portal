import type { Period, Weekday } from "@prisma/client"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/options"

export type Lesson = { title: string; detail?: string }
/** Lessons keyed `${day}:${periodId}`. */
export type LessonMap = Map<string, Lesson>

type Props = { periods: Pick<Period, "id" | "name" | "startsAt" | "endsAt" | "isBreak">[]; lessons: LessonMap; today: Weekday | null }

/**
 * A week of lessons. Wide screens get the familiar grid (days across, periods
 * down); phones get one card per day, today's first, so nothing scrolls sideways.
 */
export function WeekView({ periods, lessons, today }: Props) {
  const days = today ? [today, ...WEEKDAYS.filter((d) => d !== today)] : [...WEEKDAYS]
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
          <thead>
            <tr className="bg-navy-50/60">
              <th className="w-28 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-navy">Time</th>
              {WEEKDAYS.map((d) => (
                <th
                  key={d}
                  className={cn(
                    "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-navy",
                    d === today && "bg-gold-50 text-gold-700"
                  )}
                >
                  {WEEKDAY_LABELS[d]}
                  {d === today ? " · Today" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) =>
              p.isBreak ? (
                <tr key={p.id} className="border-t bg-muted/40">
                  <td className="px-3 py-1.5 text-xs tabular-nums text-muted-foreground">
                    {p.startsAt}–{p.endsAt}
                  </td>
                  <td colSpan={5} className="px-3 py-1.5 text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {p.name}
                  </td>
                </tr>
              ) : (
                <tr key={p.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium text-navy">{p.name}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {p.startsAt}–{p.endsAt}
                    </p>
                  </td>
                  {WEEKDAYS.map((d) => {
                    const lesson = lessons.get(`${d}:${p.id}`)
                    return (
                      <td key={d} className={cn("px-2 py-1.5", d === today && "bg-gold-50/50")}>
                        {lesson ? (
                          <div className="rounded-md border-l-4 border-maroon bg-card px-2 py-1.5 shadow-sm">
                            <p className="truncate font-semibold text-navy">{lesson.title}</p>
                            {lesson.detail ? <p className="truncate text-xs text-muted-foreground">{lesson.detail}</p> : null}
                          </div>
                        ) : (
                          <span className="block px-2 py-1.5 text-xs text-muted-foreground/60">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>

      {/* Phones: one folding card per day; only today (Monday at the weekend) starts open. */}
      <div className="space-y-3 md:hidden">
        {days.map((d, i) => (
          <details key={d} open={i === 0} className={cn("surface-card group overflow-hidden", d === today && "ring-2 ring-gold")}>
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center justify-between px-4 py-2.5 font-heading font-bold text-navy [&::-webkit-details-marker]:hidden",
                d === today ? "bg-gold-50" : "bg-navy-50/60"
              )}
            >
              <span>
                {WEEKDAY_LABELS[d]}
                {d === today ? <span className="ml-2 text-xs font-semibold text-gold-700">Today</span> : null}
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <ul className="divide-y">
              {periods.map((p) => {
                const lesson = lessons.get(`${d}:${p.id}`)
                return (
                  <li key={p.id} className={cn("flex items-center gap-3 px-4 py-2 text-sm", p.isBreak && "bg-muted/40")}>
                    <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
                      {p.startsAt}–{p.endsAt}
                    </span>
                    {p.isBreak ? (
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{p.name}</span>
                    ) : lesson ? (
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-navy">{lesson.title}</span>
                        {lesson.detail ? <span className="block truncate text-xs text-muted-foreground">{lesson.detail}</span> : null}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/60">Free</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </details>
        ))}
      </div>
    </>
  )
}
