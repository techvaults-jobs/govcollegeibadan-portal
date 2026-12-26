import type { Metadata } from "next"
import { CalendarPlus, Trash2, Plus } from "lucide-react"
import type { EventCategory } from "@prisma/client"
import { requireUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { lagosToday, schoolDay } from "@/lib/utils"
import { calendarEntries, CATEGORY_LABELS, type CalendarEntry } from "@/lib/calendar"
import { createEvent, deleteEvent } from "@/app/actions/calendar"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { UrlSelect } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Calendar" }

const TONE: Record<EventCategory, "default" | "maroon" | "success" | "gold" | "warning" | "muted"> = {
  ACADEMIC: "default",
  EXAM: "maroon",
  HOLIDAY: "success",
  MEETING: "gold",
  SPORTS: "warning",
  OTHER: "muted",
}
const DAY_MS = 86_400_000
// Calendar dates are whole days stored at midnight UTC, so they are read in UTC.
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options })
const monthOf = fmt({ month: "long", year: "numeric" })
const weekday = fmt({ weekday: "short" })
const dayNo = fmt({ day: "numeric" })
const short = fmt({ day: "numeric", month: "short" })

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireUser()
  const { view } = await searchParams
  const manage = can(user.role, "calendar.manage")
  const today = schoolDay(lagosToday())!
  const past = view === "past"
  const entries = await calendarEntries(
    user.role,
    past ? new Date(today.getTime() - 365 * DAY_MS) : today,
    past ? new Date(today.getTime() - DAY_MS) : new Date(today.getTime() + 400 * DAY_MS)
  )
  const shown = past ? [...entries].reverse() : entries
  const months = [...new Set(shown.map((e) => monthOf.format(e.startsOn)))]

  return (
    <div className="space-y-6">
      <PageHeader
        title="School Calendar"
        description="Term dates, exams, holidays, meetings and sports. Download it into your phone's calendar so you never miss a date."
        actions={
          <>
            <a
              href="/api/calendar"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold hover:bg-muted"
            >
              <CalendarPlus className="h-4 w-4" /> Add to my calendar
            </a>
            <JumpButton target="add-event">
              <Plus /> Add an event
            </JumpButton>
          </>
        }
      />
      <UrlSelect
        name="view"
        options={[
          { value: "", label: "Coming up" },
          { value: "past", label: "Past year" },
        ]}
      />
      <div className={`grid gap-6 ${manage ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <div className="space-y-6">
          {shown.length === 0 ? <EmptyState title={past ? "Nothing in the past year" : "Nothing on the calendar yet"} /> : null}
          {months.map((month) => (
            <section key={month} className="space-y-2">
              <h2 className="font-heading text-lg font-bold text-navy">{month}</h2>
              <Card className="divide-y overflow-hidden">
                {shown
                  .filter((e) => monthOf.format(e.startsOn) === month)
                  .map((e) => (
                    <Entry key={e.id} entry={e} manage={manage} today={today} />
                  ))}
              </Card>
            </section>
          ))}
        </div>
        {manage ? (
          <Card id="add-event" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Add an event</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createEvent} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Event" htmlFor="ev-title">
                  <Input id="ev-title" name="title" placeholder="Inter-house sports" required />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="From" htmlFor="ev-start">
                    <Input id="ev-start" name="startsOn" type="date" required />
                  </Field>
                  <Field label="To (optional)" htmlFor="ev-end">
                    <Input id="ev-end" name="endsOn" type="date" />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Type" htmlFor="ev-cat">
                    <Select id="ev-cat" name="category" defaultValue="ACADEMIC">
                      {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Who sees it" htmlFor="ev-aud">
                    <Select id="ev-aud" name="audience" defaultValue="EVERYONE">
                      <option value="EVERYONE">Everyone</option>
                      <option value="PARENTS">Parents</option>
                      <option value="STUDENTS">Students</option>
                      <option value="STAFF">Staff only</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Details" htmlFor="ev-desc">
                  <Textarea id="ev-desc" name="description" rows={3} maxLength={500} placeholder="Venue, time, what to bring" />
                </Field>
                <SubmitButton>Add to calendar</SubmitButton>
              </ActionForm>
              <p className="mt-3 text-xs text-muted-foreground">
                Term start and end dates and fee due dates appear automatically from Sessions &amp; Terms.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}

function Entry({ entry, manage, today }: { entry: CalendarEntry; manage: boolean; today: Date }) {
  const isToday = entry.startsOn.getTime() === today.getTime() || (entry.endsOn && entry.startsOn <= today && entry.endsOn >= today)
  return (
    <div className={`flex items-start gap-3 px-4 py-3 ${isToday ? "bg-gold-50" : ""}`}>
      <div className="w-12 shrink-0 rounded-md border bg-card py-1 text-center leading-tight">
        <p className="text-[10px] font-semibold uppercase text-muted-foreground">{weekday.format(entry.startsOn)}</p>
        <p className="font-heading text-xl font-bold text-navy">{dayNo.format(entry.startsOn)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-navy">{entry.title}</p>
          <Badge variant={TONE[entry.category]}>{CATEGORY_LABELS[entry.category]}</Badge>
          {isToday ? <Badge variant="gold">Today</Badge> : null}
        </div>
        {entry.endsOn ? (
          <p className="text-xs text-muted-foreground">
            {short.format(entry.startsOn)} – {short.format(entry.endsOn)}
          </p>
        ) : null}
        {entry.description ? <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{entry.description}</p> : null}
      </div>
      {manage && entry.editable ? (
        <ActionForm action={deleteEvent} confirm={`Remove ${entry.title} from the calendar?`}>
          <input type="hidden" name="id" value={entry.id} />
          <button
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
            aria-label={`Remove ${entry.title}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </ActionForm>
      ) : null}
    </div>
  )
}
