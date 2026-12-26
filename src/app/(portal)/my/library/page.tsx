import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { formatDate, fullName, lagosToday, schoolDay } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Library Books" }

export default async function MyLibraryPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  const today = schoolDay(lagosToday())!
  const children = await prisma.student.findMany({
    where: { id: { in: ids } },
    include: { bookLoans: { include: { book: true }, orderBy: { borrowedAt: "desc" }, take: 10 } },
    orderBy: { firstName: "asc" },
  })
  return (
    <div className="space-y-6">
      <PageHeader title="Library Books" description="Books borrowed from the school library and when they are due back." />
      {children.every((c) => c.bookLoans.length === 0) ? <EmptyState title="No library books borrowed" /> : null}
      {children
        .filter((c) => c.bookLoans.length)
        .map((c) => (
          <Card key={c.id}>
            <CardHeader>
              <CardTitle>{fullName(c)}</CardTitle>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {c.bookLoans.map((l) => {
                const late = !l.returnedAt && l.dueOn < today
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{l.book.title}</span>
                      <span className="block text-xs text-muted-foreground">Borrowed {formatDate(l.borrowedAt)}</span>
                    </span>
                    {l.returnedAt ? (
                      <Badge variant="muted">Returned {formatDate(l.returnedAt)}</Badge>
                    ) : (
                      <Badge variant={late ? "danger" : "default"}>
                        {late ? "Overdue since" : "Due"} {formatDate(l.dueOn)}
                      </Badge>
                    )}
                  </div>
                )
              })}
            </CardContent>
          </Card>
        ))}
    </div>
  )
}
