import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { formatDateTime, fullName } from "@/lib/utils"
import { EXEAT_LABELS, EXEAT_TONE } from "@/lib/options"
import { requestExeat, cancelExeat } from "@/app/actions/exeats"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { ExeatFields } from "@/components/forms/exeat-fields"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Exeats" }

export default async function MyExeatsPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const boarders = await prisma.student.findMany({
    where: { id: { in: ids }, isBoarder: true, status: "ACTIVE" },
    orderBy: { firstName: "asc" },
  })
  const exeats = await prisma.exeat.findMany({
    where: { studentId: { in: boarders.map((b) => b.id) } },
    include: { student: true },
    orderBy: { leaveAt: "desc" },
    take: 30,
  })
  const header = (
    <PageHeader
      title="Exeats"
      description="Ask for permission for your boarder to leave school. The house master approves it, and you are told when your child leaves and returns."
      actions={
        <JumpButton target="request-exeat">
          <Plus /> Request an exeat
        </JumpButton>
      }
    />
  )
  if (boarders.length === 0)
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="No boarders">Exeats are for boarders. None of your children is a boarder this term.</EmptyState>
      </div>
    )
  const canRequest = user.role === "PARENT"

  return (
    <div className="space-y-6">
      {header}
      <div className={`grid gap-6 ${canRequest ? "xl:grid-cols-[minmax(0,1fr)_420px]" : ""}`}>
        <div className="min-w-0 space-y-3">
          {exeats.length === 0 ? <EmptyState title="No exeats yet" /> : null}
          {exeats.map((e) => (
            <Card key={e.id}>
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-navy">
                    {fullName(e.student)} <span className="font-mono text-xs font-normal text-muted-foreground">{e.number}</span>
                  </p>
                  <Badge variant={EXEAT_TONE[e.status]}>{EXEAT_LABELS[e.status]}</Badge>
                </div>
                <p className="text-sm">
                  {formatDateTime(e.leaveAt)} <span className="text-muted-foreground">to</span> {formatDateTime(e.returnBy)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {e.reason} · Collected by {e.collectorName}
                </p>
                {e.decisionNote ? <p className="text-sm text-maroon">House master: {e.decisionNote}</p> : null}
                {e.checkedOutAt ? (
                  <p className="text-xs text-muted-foreground">
                    Left {formatDateTime(e.checkedOutAt)}
                    {e.checkedInAt ? ` · Back ${formatDateTime(e.checkedInAt)}` : ""}
                  </p>
                ) : null}
                {canRequest && (e.status === "REQUESTED" || e.status === "APPROVED") ? (
                  <ActionForm action={cancelExeat} confirm={`Cancel exeat ${e.number}?`}>
                    <input type="hidden" name="exeatId" value={e.id} />
                    <SubmitButton size="sm" variant="ghost" className="px-0 text-destructive">
                      Cancel this exeat
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
        {canRequest ? (
          <Card id="request-exeat" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Request an exeat</CardTitle>
              <CardDescription>The person collecting must show identification at the gate.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={requestExeat} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Child" htmlFor="studentId">
                  <Select id="studentId" name="studentId" defaultValue={boarders.length === 1 ? boarders[0].id : ""} required>
                    {boarders.length > 1 ? (
                      <option value="" disabled>
                        Choose
                      </option>
                    ) : null}
                    {boarders.map((b) => (
                      <option key={b.id} value={b.id}>
                        {fullName(b)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <ExeatFields />
                <SubmitButton>Send request</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
