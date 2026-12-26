import "server-only"
import type { AnnouncementAudience, EventCategory, UserRole } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { TERM_LABELS } from "@/lib/terms"

export type CalendarEntry = {
  id: string
  title: string
  description?: string | null
  category: EventCategory
  startsOn: Date
  endsOn: Date | null
  /** Term dates come from Sessions & Terms; only school events can be removed here. */
  editable: boolean
}

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  ACADEMIC: "Academic",
  EXAM: "Exams",
  HOLIDAY: "Holiday",
  MEETING: "Meeting",
  SPORTS: "Sports",
  OTHER: "Other",
}

export function audiencesFor(role: UserRole): AnnouncementAudience[] {
  if (role === "PARENT") return ["EVERYONE", "PARENTS"]
  if (role === "STUDENT") return ["EVERYONE", "STUDENTS"]
  return ["EVERYONE", "STAFF", "PARENTS", "STUDENTS"]
}

/** School events and term dates between two days, earliest first. */
export async function calendarEntries(role: UserRole, from: Date, to: Date): Promise<CalendarEntry[]> {
  const [events, terms] = await Promise.all([
    prisma.schoolEvent.findMany({
      where: {
        audience: { in: audiencesFor(role) },
        OR: [{ startsOn: { gte: from, lte: to } }, { endsOn: { gte: from }, startsOn: { lte: to } }],
      },
      orderBy: { startsOn: "asc" },
    }),
    prisma.term.findMany({ include: { session: true } }),
  ])
  const entries: CalendarEntry[] = events.map((e) => ({ ...e, editable: true }))
  for (const term of terms) {
    const name = `${TERM_LABELS[term.name]} ${term.session.name}`
    const dated: [Date | null, string, EventCategory][] = [
      [term.startsOn, `${name} begins`, "ACADEMIC"],
      [term.endsOn, `${name} ends`, "ACADEMIC"],
      [term.feesDueOn, `${TERM_LABELS[term.name]} fees due`, "OTHER"],
    ]
    for (const [date, title, category] of dated) {
      if (date && date >= from && date <= to)
        entries.push({ id: `${term.id}:${title}`, title, category, startsOn: date, endsOn: null, editable: false })
    }
  }
  return entries.sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime())
}
