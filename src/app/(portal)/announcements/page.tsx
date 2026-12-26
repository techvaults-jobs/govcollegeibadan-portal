import type { Metadata } from "next"
import { Pin, Trash2, Plus } from "lucide-react"
import type { AnnouncementAudience } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/session"
import { can, isStaffRole } from "@/lib/roles"
import { formatDateTime } from "@/lib/utils"
import { createAnnouncement, deleteAnnouncement } from "@/app/actions/admin"
import { JumpButton } from "@/components/layout/jump-button"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Announcements" }

export default async function AnnouncementsPage() {
  const user = await requireUser()
  const manage = can(user.role, "announcements.manage")
  const audiences: AnnouncementAudience[] = manage
    ? ["EVERYONE", "STAFF", "PARENTS", "STUDENTS"]
    : ["EVERYONE", user.role === "PARENT" ? "PARENTS" : user.role === "STUDENT" ? "STUDENTS" : "STAFF"]
  const items = await prisma.announcement.findMany({
    where: { audience: { in: audiences } },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    take: 50,
  })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="News and notices from the school."
        actions={
          <JumpButton target="post-announcement">
            <Plus /> Post an announcement
          </JumpButton>
        }
      />
      <div className={`grid gap-6 ${manage ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <div className="space-y-4">
          {items.length === 0 ? <EmptyState title="No announcements yet" /> : null}
          {items.map((a) => (
            <Card key={a.id} className={a.isPinned ? "border-l-4 border-l-gold" : ""}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {a.isPinned ? <Pin className="h-4 w-4 text-gold" /> : null}
                    {a.title}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(a.createdAt)}{" "}
                    {isStaffRole(user.role) ? (
                      <Badge variant="muted" className="ml-1">
                        {a.audience.toLowerCase()}
                      </Badge>
                    ) : null}
                  </p>
                </div>
                {manage ? (
                  <ActionForm action={deleteAnnouncement} confirm="Remove this announcement?">
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton variant="ghost" size="icon" pendingText="" aria-label="Remove">
                      <Trash2 className="text-destructive" />
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </CardHeader>
              <CardContent className="whitespace-pre-line text-sm">{a.body}</CardContent>
            </Card>
          ))}
        </div>
        {manage ? (
          <Card id="post-announcement" className="scroll-mt-24 transition-shadow h-fit">
            <CardHeader>
              <CardTitle>Post an announcement</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionForm action={createAnnouncement} resetOnSuccess className="flex flex-col gap-3">
                <Field label="Title" htmlFor="title">
                  <Input id="title" name="title" required />
                </Field>
                <Field label="Message" htmlFor="body">
                  <Textarea id="body" name="body" rows={6} required />
                </Field>
                <Field label="Who sees it" htmlFor="audience">
                  <Select id="audience" name="audience">
                    <option value="EVERYONE">Everyone</option>
                    <option value="PARENTS">Parents</option>
                    <option value="STUDENTS">Students</option>
                    <option value="STAFF">Staff</option>
                  </Select>
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="isPinned" className="accent-maroon" /> Pin to the top of dashboards
                </label>
                <SubmitButton>Post</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
