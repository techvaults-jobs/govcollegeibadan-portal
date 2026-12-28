import "server-only"
import { lagosToday, schoolDay } from "@/lib/utils"

/** Weeks a term can have; notes beyond it are refused. */
export const MAX_TERM_WEEKS = 14

/** The term's teaching week for a day: week 1 starts on the term's first day. */
export function termWeek(term: { startsOn: Date | null }, day: Date = schoolDay(lagosToday())!) {
  if (!term.startsOn) return 1
  const week = Math.floor((day.getTime() - term.startsOn.getTime()) / (7 * 86_400_000)) + 1
  return Math.min(Math.max(week, 1), MAX_TERM_WEEKS)
}
