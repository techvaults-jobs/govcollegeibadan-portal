import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { ROLE_LABELS } from "@/lib/roles"
import { formatDateTime } from "@/lib/utils"
import { createStaff, resetLogin, setUserActive } from "@/app/actions/admin"
import { Plus } from "lucide-react"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader } from "@/components/layout/page-header"
import { UrlSearch, UrlSelect } from "@/components/forms/url-filters"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, THead, TBody, TR, TH, TD, EmptyRow } from "@/components/ui/table"
import { Avatar } from "@/components/ui/avatar"
import { PhotoUpload } from "@/components/forms/photo-upload"
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"
import { photoUrl, photoVersions } from "@/lib/photos"

export const metadata: Metadata = { title: "Staff & Logins" }

const ROLES = [
  "TEACHER",
  "PRINCIPAL",
  "BURSAR",
  "HOUSE_MASTER",
  "NURSE",
  "SECURITY",
  "LIBRARIAN",
  "STORE_KEEPER",
  "BUTTERY_OPERATOR",
  "SUPER_ADMIN",
] as const

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  const me = await requireCapability("staff.manage")
  const { q, role } = await searchParams
  const staff = await prisma.user.findMany({
    where: {
      role: role && (ROLES as readonly string[]).includes(role) ? (role as (typeof ROLES)[number]) : { notIn: ["PARENT", "STUDENT"] },
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
              { staff: { staffNo: { contains: q, mode: "insensitive" } } },
              { staff: { designation: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: { staff: true },
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
  })
  const photos = await photoVersions(
    "STAFF",
    staff.flatMap((u) => (u.staff ? [u.staff.id] : []))
  )
  const initials = (name: string) =>
    name
      .split(" ")
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Logins"
        description="Everyone who works in the portal and what their role lets them do."
        actions={
          <JumpButton target="new-staff">
            <Plus /> New staff login
          </JumpButton>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-2">
            <UrlSearch placeholder="Name, email, phone or staff no." />
            <UrlSelect name="role" placeholder="Every role" options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} />
          </div>
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Role</TH>
                  <TH>Last sign-in</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {staff.length === 0 ? <EmptyRow colSpan={4}>No staff match.</EmptyRow> : null}
                {staff.map((u) => (
                  <TR key={u.id} className={u.isActive ? "" : "opacity-50"}>
                    <TD>
                      <div className="flex items-center gap-3">
                        {u.staff ? (
                          <Dialog>
                            <DialogTrigger
                              className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Photo of ${u.name}`}
                            >
                              <Avatar
                                src={photos.has(u.staff.id) ? photoUrl("STAFF", u.staff.id, photos.get(u.staff.id)!) : null}
                                initials={initials(u.name)}
                                className="h-11 w-9 text-xs"
                              />
                            </DialogTrigger>
                            <DialogContent
                              size="sm"
                              title={`Photo · ${u.name}`}
                              description="Take it with the phone camera or choose one from the gallery. It is cropped to passport shape."
                            >
                              <PhotoUpload
                                type="staff"
                                ownerId={u.staff.id}
                                initials={initials(u.name)}
                                current={photos.has(u.staff.id) ? photoUrl("STAFF", u.staff.id, photos.get(u.staff.id)!) : null}
                              />
                            </DialogContent>
                          </Dialog>
                        ) : null}
                        <div className="min-w-0">
                          <p className="font-medium">
                            {u.staff?.title} {u.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {u.email} {u.staff ? `· ${u.staff.staffNo}` : ""} {u.staff?.designation ? `· ${u.staff.designation}` : ""}
                          </p>
                        </div>
                      </div>
                    </TD>
                    <TD>
                      <Badge variant={u.role === "SUPER_ADMIN" || u.role === "PRINCIPAL" ? "maroon" : "default"}>
                        {ROLE_LABELS[u.role]}
                      </Badge>
                    </TD>
                    <TD className="text-xs text-muted-foreground">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</TD>
                    <TD className="space-y-1 text-right">
                      {u.id !== me.id && (u.role !== "SUPER_ADMIN" || me.role === "SUPER_ADMIN") ? (
                        <>
                          <ActionForm action={resetLogin} inlineResult confirm={`New temporary password for ${u.name}?`}>
                            <input type="hidden" name="userId" value={u.id} />
                            <SubmitButton size="sm" variant="ghost" pendingText="…">
                              Reset password
                            </SubmitButton>
                          </ActionForm>
                          <ActionForm action={setUserActive} confirm={u.isActive ? `Stop ${u.name} signing in?` : undefined}>
                            <input type="hidden" name="userId" value={u.id} />
                            <input type="hidden" name="active" value={u.isActive ? "0" : "1"} />
                            <SubmitButton size="sm" variant="ghost" pendingText="…" className={u.isActive ? "text-destructive" : ""}>
                              {u.isActive ? "Deactivate" : "Reactivate"}
                            </SubmitButton>
                          </ActionForm>
                        </>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
        <div className="space-y-6">
          <Card id="new-staff" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>New staff login</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createStaff} resetOnSuccess inlineResult className="flex flex-col gap-3">
                <div className="grid grid-cols-[80px_1fr] gap-2">
                  <Field label="Title" htmlFor="title">
                    <Input id="title" name="title" placeholder="Mr" />
                  </Field>
                  <Field label="Full name" htmlFor="name">
                    <Input id="name" name="name" required />
                  </Field>
                </div>
                <Field label="Email" htmlFor="email">
                  <Input id="email" name="email" type="email" required />
                </Field>
                <Field label="Role" htmlFor="role">
                  <Select id="role" name="role" defaultValue="TEACHER">
                    {ROLES.filter((r) => r !== "SUPER_ADMIN" || me.role === "SUPER_ADMIN").map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Designation" htmlFor="designation">
                  <Input id="designation" name="designation" placeholder="Chemistry Teacher" />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Phone" htmlFor="phone">
                    <Input id="phone" name="phone" inputMode="tel" />
                  </Field>
                  <Field label="Staff no." htmlFor="staffNo">
                    <Input id="staffNo" name="staffNo" placeholder="Auto" />
                  </Field>
                </div>
                <SubmitButton>Create login</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
