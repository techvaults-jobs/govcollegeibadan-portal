import { getCurrentUser } from "@/lib/session"
import { calendarEntries } from "@/lib/calendar"
import { lagosToday, schoolDay } from "@/lib/utils"

export const dynamic = "force-dynamic"

const DAY_MS = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "")
/** iCalendar text: backslash, semicolon, comma and newlines escaped, lines folded at 75 octets. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
const fold = (line: string) => line.match(/.{1,73}/g)!.join("\r\n ")

/** The calendar as an .ics file: open it on a phone or in Outlook to add every date at once. */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return new Response("Sign in first", { status: 401 })
  const today = schoolDay(lagosToday())!
  const entries = await calendarEntries(user.role, new Date(today.getTime() - 30 * DAY_MS), new Date(today.getTime() + 400 * DAY_MS))
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Government College Ibadan//GCI Portal//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Government College Ibadan",
    ...entries.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.id.replace(/[^A-Za-z0-9:-]/g, "")}@gci-portal`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.startsOn)}`,
      // All-day events end the day after their last day.
      `DTEND;VALUE=DATE:${ymd(new Date((e.endsOn ?? e.startsOn).getTime() + DAY_MS))}`,
      fold(`SUMMARY:${esc(e.title)}`),
      ...(e.description ? [fold(`DESCRIPTION:${esc(e.description)}`)] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ]
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="gci-calendar.ics"',
      "Cache-Control": "private, no-store",
    },
  })
}
