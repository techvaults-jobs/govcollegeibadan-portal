import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { fullName } from "@/lib/utils"
import { classSlots, lagosWeekday, listPeriods } from "@/lib/timetable"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { PrintButton } from "@/components/forms/print-button"
import { WeekView, type LessonMap } from "@/components/timetable/week-view"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata: Metadata = { title: "Timetable" }

export default async function MyTimetablePage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const [children, periods] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, include: { classArm: true }, orderBy: { firstName: "asc" } }),
    listPeriods(),
  ])
  const today = lagosWeekday()
  const header = (
    <PageHeader
      title="Timetable"
      description="The weekly lessons for each class, with the teacher for every subject."
      actions={<PrintButton>Print</PrintButton>}
    />
  )
  if (children.length === 0 || periods.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="No timetable yet">The school has not published the timetable.</EmptyState>
      </div>
    )

  return (
    <div className="space-y-6">
      {header}
      {await Promise.all(
        children.map(async (child) => {
          const slots = child.classArmId ? await classSlots(child.classArmId) : []
          const lessons: LessonMap = new Map(
            slots.map((s) => [
              `${s.day}:${s.periodId}`,
              {
                title: s.classSubject.subject.name,
                detail: [s.classSubject.teacher?.user.name, s.room].filter(Boolean).join(" · ") || undefined,
              },
            ])
          )
          return (
            <Card key={child.id}>
              <CardHeader>
                <CardTitle>{fullName(child)}</CardTitle>
                <CardDescription>{child.classArm?.name ?? "No class"}</CardDescription>
              </CardHeader>
              <CardContent className="p-3 pt-0 sm:p-4 sm:pt-0">
                {slots.length ? (
                  <WeekView periods={periods} lessons={lessons} today={today} />
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">The timetable for this class has not been set yet.</p>
                )}
              </CardContent>
            </Card>
          )
        })
      )}
    </div>
  )
}
