import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "@/lib/student-import"
import { PageHeader } from "@/components/layout/page-header"
import { ImportForm } from "@/components/students/import-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata: Metadata = { title: "Import Students" }

export default async function ImportPage() {
  await requireCapability("students.import")
  const [arms, houses] = await Promise.all([
    prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }),
    prisma.house.findMany({ orderBy: { name: "asc" } }),
  ])
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/students", label: "Students" }}
        title="Import Students"
        description={`Admit up to ${MAX_IMPORT_ROWS} students at once from a spreadsheet saved as CSV. Their logins, and new parents' logins, are created too.`}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <ImportForm />
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>How to prepare the sheet</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1.5 pl-4">
              <li>
                <a href="/templates/gci-students-import.csv" download className="font-semibold text-secondary underline">
                  Download the template
                </a>{" "}
                and fill one student per row.
              </li>
              <li>
                In Excel or Google Sheets, save or download it as <strong>CSV</strong>.
              </li>
              <li>
                Choose the file here and press <strong>Check</strong>. Fix any rows it lists, then <strong>Import</strong>.
              </li>
            </ol>
            <p className="font-semibold text-navy">Columns</p>
            <p className="font-mono text-xs leading-relaxed text-muted-foreground">{IMPORT_COLUMNS.join(", ")}</p>
            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              <li>Required: surname, first_name, class.</li>
              <li>Leave admission_no empty to number them automatically.</li>
              <li>boarder: Yes or No (empty means Yes).</li>
              <li>Brothers share a parent: use the same parent_email on each row.</li>
            </ul>
            <p className="font-semibold text-navy">Class names</p>
            <p className="text-xs text-muted-foreground">{arms.map((a) => a.name).join(" · ")}</p>
            <p className="font-semibold text-navy">Houses</p>
            <p className="text-xs text-muted-foreground">{houses.map((h) => h.name).join(" · ")}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
