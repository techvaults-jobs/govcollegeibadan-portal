"use client"

import { useState } from "react"
import type { ActionState } from "@/lib/action-state"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Button, type ButtonProps } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog"

type Props = {
  action: (state: ActionState, form: FormData) => Promise<ActionState>
  /** The button that opens the dialog. */
  trigger: React.ReactNode
  triggerVariant?: ButtonProps["variant"]
  triggerSize?: ButtonProps["size"]
  title: string
  description?: React.ReactNode
  icon?: React.ReactNode
  tone?: "default" | "danger" | "success"
  submitLabel: string
  /** The fields (and hidden inputs) the action needs. */
  children: React.ReactNode
  /** Open on arrival (e.g. a link from another page asked for this form). */
  defaultOpen?: boolean
}

/**
 * A button that opens a dialog holding a short form: declining with a reason,
 * correcting a record. The dialog closes itself when the action succeeds; on a
 * refusal it stays open with what was typed, and the reason shows as a toast.
 */
export function ActionDialog({
  action,
  trigger,
  triggerVariant = "outline",
  triggerSize = "sm",
  title,
  description,
  icon,
  tone,
  submitLabel,
  children,
  defaultOpen = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={triggerVariant} size={triggerSize}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} description={description} icon={icon} tone={tone}>
        <ActionForm action={action} onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
          {children}
          <div className="-mx-5 -mb-4 mt-2 flex flex-col-reverse gap-2 border-t bg-muted/30 px-5 py-4 sm:-mx-6 sm:flex-row sm:justify-end sm:px-6">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <SubmitButton variant={tone === "danger" ? "destructive" : "default"}>{submitLabel}</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
