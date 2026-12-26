import type { Metadata } from "next"
import { Award, ShieldAlert } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { getCurrentTerm, termLabel } from "@/lib/terms"
import { formatDate, fullName } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata: Metadata = { title: "Conduct" }

export default async function MyConductPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const term = await getCurrentTerm()
  const children = await prisma.student.findMany({
    where: { id: { in: ids }, status: "ACTIVE" },
    include: { conduct: { orderBy: { createdAt: "desc" }, take: 30 }, house: true },
    orderBy: { firstName: "asc" },
  })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Conduct"
        description="Merits earned and any incidents recorded by teachers and house masters. Merits add points to the house; incidents take them away."
      />
      {children.every((c) => c.conduct.length === 0) ? <EmptyState title="Nothing recorded yet" /> : null}
      {children
        .filter((c) => c.conduct.length)
        .map((c) => {
          const thisTerm = c.conduct.filter((r) => term && r.termId === term.id)
          const merits = thisTerm.filter((r) => r.kind === "MERIT")
          const incidents = thisTerm.filter((r) => r.kind === "INCIDENT")
          return (
            <Card key={c.id}>
              <CardHeader>
                <CardTitle>{user.role === "STUDENT" ? "My conduct" : fullName(c)}</CardTitle>
                <CardDescription>
                  {term ? `${termLabel(term)}: ` : ""}
                  {merits.length} merit{merits.length === 1 ? "" : "s"}, {incidents.length} incident{incidents.length === 1 ? "" : "s"} ·{" "}
                  {thisTerm.reduce((n, r) => n + r.points, 0)} points for {c.house?.name ?? "the house"}
                </CardDescription>
              </CardHeader>
              <ul className="divide-y border-t">
                {c.conduct.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                    {r.kind === "MERIT" ? (
                      <Award className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label="Merit" />
                    ) : (
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-maroon" aria-label="Incident" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-navy">
                        {r.category}{" "}
                        <span className={`text-sm font-normal ${r.points > 0 ? "text-emerald-700" : "text-maroon"}`}>
                          ({r.points > 0 ? `+${r.points}` : r.points})
                        </span>
                      </p>
                      <p className="text-sm">{r.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(r.createdAt)}
                        {r.sanction ? ` · ${r.sanction}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })}
    </div>
  )
}
