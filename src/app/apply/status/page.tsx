import type { Metadata } from "next"
import { CalendarClock, MapPin } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { APPLICATION_LABELS, APPLICATION_TONE, levelLabel } from "@/lib/options"
import { formatDateTime } from "@/lib/utils"
import { PublicShell } from "@/components/layout/public-shell"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Check an application" }

/** Public: progress of an application, found only with its number and the parent's phone. Shows no personal details beyond the child's first name. */
export default async function StatusPage({ searchParams }: { searchParams: Promise<{ no?: string; phone?: string }> }) {
  const { no, phone } = await searchParams
  const digits = (phone ?? "").replace(/\D/g, "").slice(-10)
  const app = no && digits.length === 10 ? await prisma.application.findUnique({ where: { number: no.trim().toUpperCase() } }) : null
  const match = app && app.parentPhone.slice(-10) === digits ? app : null
  return (
    <PublicShell>
      <div className="mx-auto max-w-xl space-y-6">
        <h1 className="gold-rule text-3xl font-bold text-navy">Check an application</h1>
        <Card>
          <CardContent className="p-5">
            <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Application number" htmlFor="no">
                <Input id="no" name="no" defaultValue={no} placeholder="GCI-APP-…" required />
              </Field>
              <Field label="Mobile number" htmlFor="phone">
                <Input id="phone" name="phone" defaultValue={phone} inputMode="tel" placeholder="0803 123 4567" required />
              </Field>
              <Button type="submit">Check</Button>
            </form>
          </CardContent>
        </Card>
        {no && phone && !match ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            No application matches that number and mobile number. Check both and try again.
          </p>
        ) : null}
        {match ? (
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>
                {match.firstName} · {levelLabel(match.level)}
              </CardTitle>
              <Badge variant={APPLICATION_TONE[match.status]}>{APPLICATION_LABELS[match.status]}</Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {match.status === "SHORTLISTED" && match.examAt ? (
                <div className="space-y-1 rounded-md bg-navy-50 p-3">
                  <p className="flex items-center gap-2 font-semibold text-navy">
                    <CalendarClock className="h-4 w-4" /> Entrance exam: {formatDateTime(match.examAt)}
                  </p>
                  {match.examVenue ? (
                    <p className="flex items-center gap-2">
                      <MapPin className="h-4 w-4" /> {match.examVenue}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <p>{match.message ?? "Your application has been received and will be reviewed by the school."}</p>
              <p className="text-xs text-muted-foreground">Application {match.number}</p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </PublicShell>
  )
}
