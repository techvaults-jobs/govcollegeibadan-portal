import type { Metadata } from "next"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDateTime } from "@/lib/utils"
import { createParent, resetLogin } from "@/app/actions/admin"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { UrlSearch } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Parents" }

export default async function ParentsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireCapability("parents.manage")
  const { q } = await searchParams
  const parents = await prisma.parent.findMany({
    where: q
      ? {
          user: {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
            ],
          },
        }
      : {},
    include: { user: true, children: { include: { student: true } } },
    orderBy: { user: { name: "asc" } },
    take: 100,
  })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Parents"
        description="Parent and guardian logins. A parent sees fees, results, hostel lists, orders and buttery cards for the children linked to them."
        actions={
          <JumpButton target="new-parent">
            <Plus /> New parent login
          </JumpButton>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <UrlSearch placeholder="Name, email or phone" />
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Parent</TH>
                  <TH>Children</TH>
                  <TH>Last sign-in</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {parents.length === 0 ? <EmptyRow colSpan={4}>No parents match.</EmptyRow> : null}
                {parents.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <p className="font-medium">{p.user.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.user.email} {p.user.phone ? `· ${p.user.phone}` : ""}
                      </p>
                    </TD>
                    <TD className="text-sm">
                      {p.children.map((c) => (
                        <Link key={c.id} href={`/students/${c.studentId}`} className="mr-2 text-secondary hover:underline">
                          {c.student.firstName} {c.student.lastName}
                        </Link>
                      ))}
                    </TD>
                    <TD className="text-xs text-muted-foreground">{p.user.lastLoginAt ? formatDateTime(p.user.lastLoginAt) : "Never"}</TD>
                    <TD className="text-right">
                      <ActionForm action={resetLogin} inlineResult confirm={`Give ${p.user.name} a new temporary password?`}>
                        <input type="hidden" name="userId" value={p.userId} />
                        <SubmitButton size="sm" variant="ghost" pendingText="…">
                          Reset password
                        </SubmitButton>
                      </ActionForm>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
        <Card id="new-parent" className="scroll-mt-24 transition-shadow h-fit">
          <CardHeader>
            <CardTitle>New parent login</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createParent} resetOnSuccess inlineResult className="flex flex-col gap-3">
              <Field label="Full name" htmlFor="name">
                <Input id="name" name="name" placeholder="Mrs Folasade Adeyemi" required />
              </Field>
              <Field label="Email" htmlFor="email">
                <Input id="email" name="email" type="email" required />
              </Field>
              <Field label="Phone" htmlFor="phone">
                <Input id="phone" name="phone" inputMode="tel" />
              </Field>
              <Field label="Occupation" htmlFor="occupation">
                <Input id="occupation" name="occupation" />
              </Field>
              <Field label="Address" htmlFor="address">
                <Input id="address" name="address" />
              </Field>
              <SubmitButton>Create login</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
