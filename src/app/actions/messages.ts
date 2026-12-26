"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { assertCapability } from "@/lib/session"
import { runAction, ok, text } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { writeAudit } from "@/lib/audit"
import { sendMessage } from "@/lib/messages"

const schema = z.object({
  audience: z.string().min(1, "Choose who the message is for."),
  title: z.string().min(3, "Give the message a subject.").max(120),
  body: z.string().min(5, "Write the message.").max(1000, "Keep it under 1,000 characters; post longer news as an announcement."),
})

export async function sendMessageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("messages.send")
    const input = schema.parse({ audience: form.get("audience"), title: text(form, "title"), body: text(form, "body") })
    const message = await sendMessage(user, input)
    await writeAudit({
      userId: user.id,
      action: "CREATE",
      entityType: "Message",
      entityId: message.id,
      detail: { to: message.audienceLabel, recipients: message.recipients, title: message.title },
    })
    revalidatePath("/messages")
    return ok(`Sent to ${message.audienceLabel}: ${message.recipients} notification${message.recipients === 1 ? "" : "s"}.`)
  })
}
