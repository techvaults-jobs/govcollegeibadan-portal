import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { formatDateTime } from "@/lib/utils"
import { audienceOptions, PLACEHOLDERS } from "@/lib/messages"
import { sendMessageAction } from "@/app/actions/messages"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Messages" }

/** Ready-made messages the bursary and form teachers send most. */
const PRESETS: Record<string, { to?: string; title: string; body: string }> = {
  fees: {
    to: "DEBTORS",
    title: "School fees reminder for {child}",
    body: "Dear parent, {child} has an outstanding balance of {balance} on this term's school fees, due {due}. Please pay online under Fees & Payments, or by transfer to the school account. Thank you.",
  },
  overdue: {
    to: "OVERDUE",
    title: "Overdue school fees: {child}",
    body: "Dear parent, {child}'s school fees balance of {balance} was due {due} and is now overdue. Please pay as soon as possible or contact the bursary to agree a payment plan.",
  },
  pta: { title: "PTA meeting", body: "Dear parents, the PTA meeting holds on … at … in the school hall. Your attendance is important." },
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ preset?: string }> }) {
  const user = await requireCapability("messages.send")
  const { preset } = await searchParams
  const [options, sent] = await Promise.all([
    audienceOptions(user),
    prisma.message.findMany({
      where: user.role === "TEACHER" ? { sentById: user.id } : {},
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ])
  const senders = await prisma.user.findMany({
    where: { id: { in: [...new Set(sent.map((m) => m.sentById))] } },
    select: { id: true, name: true },
  })
  const draft = preset ? PRESETS[preset] : undefined
  const groups = [...new Set(options.map((o) => o.group))]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Send a notice to a group of families or staff. It arrives under the bell in their portal, on the phone app too."
      />
      {options.length === 0 ? (
        <EmptyState title="No one to message">Teachers can message the families of the classes whose register they keep.</EmptyState>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Card>
            <CardHeader>
              <CardTitle>New message</CardTitle>
              <CardDescription>
                Use {PLACEHOLDERS.join(", ")} to fill in each child&apos;s first name, this term&apos;s balance and due date. Each family
                then gets its own copy.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm
                action={sendMessageAction}
                resetOnSuccess
                confirm="Send this message now? It cannot be recalled."
                className="flex flex-col gap-4"
                key={preset ?? "blank"}
              >
                <Field label="To" htmlFor="audience">
                  <Select
                    id="audience"
                    name="audience"
                    defaultValue={draft?.to && options.some((o) => o.value === draft.to) ? draft.to : ""}
                    required
                  >
                    <option value="" disabled>
                      Choose a group
                    </option>
                    {groups.map((group) => (
                      <optgroup key={group} label={group}>
                        {options
                          .filter((o) => o.group === group)
                          .map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
                <Field label="Subject" htmlFor="title">
                  <Input id="title" name="title" defaultValue={draft?.title} maxLength={120} required />
                </Field>
                <Field label="Message" htmlFor="body">
                  <Textarea id="body" name="body" rows={6} defaultValue={draft?.body} maxLength={1000} required />
                </Field>
                <SubmitButton className="sm:self-start">Send message</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Ready-made</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {Object.entries(PRESETS)
                .filter(([, p]) => !p.to || options.some((o) => o.value === p.to))
                .map(([key, p]) => (
                  <a key={key} href={`/messages?preset=${key}`} className="rounded-md border px-3 py-2 hover:bg-muted/50">
                    <span className="block font-semibold text-navy">{p.title.replace("{child}", "…").replace(": …", "")}</span>
                    <span className="line-clamp-2 text-muted-foreground">{p.body}</span>
                  </a>
                ))}
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Sent</CardTitle>
        </CardHeader>
        {sent.length === 0 ? (
          <CardContent>
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing sent yet.</p>
          </CardContent>
        ) : (
          <ul className="divide-y border-t">
            {sent.map((m) => (
              <li key={m.id} className="space-y-1 px-4 py-3 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-navy">{m.title}</p>
                  <Badge variant="muted">{m.audienceLabel}</Badge>
                  <Badge variant="success">{m.recipients} received</Badge>
                </div>
                <p className="whitespace-pre-line text-sm text-muted-foreground">{m.body}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(m.createdAt)} · {senders.find((s) => s.id === m.sentById)?.name ?? "Unknown"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
