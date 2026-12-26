"use client"

import * as React from "react"
import { useActionState, useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { toast } from "sonner"
import { AlertTriangle, Check, Copy, HelpCircle, KeyRound, Loader2 } from "lucide-react"
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog"
import { Button, type ButtonProps } from "@/components/ui/button"
import type { ActionState } from "@/lib/action-state"

type Props = {
  action: (state: ActionState, form: FormData) => Promise<ActionState>
  children: React.ReactNode
  className?: string
  /** Clear the fields after a success (a new record form). */
  resetOnSuccess?: boolean
  onSuccess?: (state: NonNullable<ActionState>) => void
  /**
   * Ask before sending, in a dialog. A string is the question ("Reverse ₦5,000? This cannot be undone.":
   * the first sentence is the heading, the rest the detail); the pressed button's words become the confirm button.
   */
  confirm?: string | ConfirmSpec
  /** Show the success message in a dialog with a Copy button (new logins and passwords to hand over). */
  inlineResult?: boolean
}

/** Sent to a form's children when it is deliberately cleared after a successful save. */
export const FORM_CLEARED = "gci:form-cleared"

/** Writes submitted values back into a form's own fields (not hidden or file inputs, which keep theirs). */
function restoreFields(form: HTMLFormElement, data: FormData) {
  const seen = new Map<string, number>()
  for (const element of Array.from(form.elements)) {
    const field = element as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    if (!field.name || ["hidden", "file", "submit", "button", "password"].includes(field.type)) continue
    const values = data.getAll(field.name).filter((v): v is string => typeof v === "string")
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
      field.checked = values.includes(field.value)
    } else if (field instanceof HTMLSelectElement && field.multiple) {
      for (const option of Array.from(field.options)) option.selected = values.includes(option.value)
    } else {
      // Several fields with one name take the submitted values in order.
      const index = seen.get(field.name) ?? 0
      seen.set(field.name, index + 1)
      if (values[index] !== undefined) field.value = values[index]
    }
  }
}

/** A form wired to a server action: shows the answer as a toast and keeps the button busy while it works. */
export type ConfirmSpec = { title: string; description?: string; confirmLabel?: string; tone?: "default" | "danger" }

/** Words that mark an action as one to think twice about: the dialog turns red. */
const DESTRUCTIVE = /\b(revers|cancel|remov|delet|withdraw|deactivat|graduat|declin|stop)/i

function readConfirm(confirm: string | ConfirmSpec, label: string): Required<ConfirmSpec> {
  if (typeof confirm !== "string") {
    return {
      title: confirm.title,
      description: confirm.description ?? "",
      confirmLabel: confirm.confirmLabel ?? label,
      tone: confirm.tone ?? (DESTRUCTIVE.test(`${confirm.title} ${label}`) ? "danger" : "default"),
    }
  }
  const split = confirm.match(/^(.+?\?)\s+(.+)$/)
  return {
    title: split ? split[1] : confirm,
    description: split ? split[2] : "",
    confirmLabel: label,
    tone: DESTRUCTIVE.test(`${confirm} ${label}`) ? "danger" : "default",
  }
}

export function ActionForm({ action, children, className, resetOnSuccess, onSuccess, confirm, inlineResult }: Props) {
  // A dropped connection makes the action call itself throw, which would
  // otherwise replace the whole page with the error screen. Answer it like
  // any other refusal instead, so the person keeps what they typed.
  //
  // The answer is shown here, as soon as it arrives, not in an effect: a form
  // that its own success removes from the page (a reversed payment, a deleted
  // line) would otherwise unmount before it could say anything.
  const safeAction = React.useCallback(
    async (prev: ActionState, form: FormData): Promise<ActionState> => {
      let result: ActionState
      try {
        result = await action(prev, form)
      } catch (error) {
        const offline = typeof navigator !== "undefined" && !navigator.onLine
        if (offline || (error instanceof TypeError && /fetch|network/i.test(error.message))) {
          result = {
            ok: false,
            message: "You appear to be offline. Nothing was saved; check your connection and try again.",
            at: Date.now(),
          }
        } else {
          throw error
        }
      }
      // Login details go to the app-wide dialog (it outlives this form, which a refresh may remove), not a toast.
      if (result?.ok && inlineResult) showCredentials(result.message)
      else if (result?.ok) toast.success(result.message)
      else if (result) toast.error(result.message)
      submitted.current = form
      return result
    },
    [action, inlineResult]
  )
  const submitted = useRef<FormData | null>(null)
  // The confirm dialog: which button asked, and whether the person has said yes.
  const [asking, setAsking] = useState<Required<ConfirmSpec> | null>(null)
  const submitter = useRef<HTMLElement | null>(null)
  const approved = useRef(false)
  const [state, formAction] = useActionState(safeAction, null)
  const formRef = useRef<HTMLFormElement>(null)
  const onSuccessRef = useRef(onSuccess)
  useEffect(() => {
    onSuccessRef.current = onSuccess
  })

  // React clears a form after every action, even one the server refused. Put
  // back what was typed, unless this was a success on a form meant to clear
  // (a new record), which is then cleared on purpose, pickers included.
  useEffect(() => {
    const form = formRef.current
    if (!state || !form) return
    if (state.ok && resetOnSuccess) {
      form.reset()
      form.dispatchEvent(new Event(FORM_CLEARED))
    } else if (submitted.current) {
      restoreFields(form, submitted.current)
    }
    if (state.ok) onSuccessRef.current?.(state)
  }, [state, resetOnSuccess])

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (!confirm) return
        if (approved.current) {
          approved.current = false
          return
        }
        event.preventDefault()
        const button = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null
        submitter.current = button
        setAsking(readConfirm(confirm, button?.textContent?.trim() || "Confirm"))
      }}
    >
      {children}
      {confirm ? (
        <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
          {asking ? (
            <DialogContent
              size="sm"
              title={asking.title}
              description={asking.description || undefined}
              tone={asking.tone === "danger" ? "danger" : "default"}
              icon={asking.tone === "danger" ? <AlertTriangle /> : <HelpCircle />}
              footer={
                <>
                  <DialogClose asChild>
                    <Button type="button" variant="outline">
                      Go back
                    </Button>
                  </DialogClose>
                  <Button
                    type="button"
                    variant={asking.tone === "danger" ? "destructive" : "default"}
                    autoFocus
                    onClick={() => {
                      approved.current = true
                      setAsking(null)
                      formRef.current?.requestSubmit(submitter.current ?? undefined)
                    }}
                  >
                    {asking.confirmLabel}
                  </Button>
                </>
              }
            />
          ) : null}
        </Dialog>
      ) : null}
    </form>
  )
}

export function SubmitButton({ children, pendingText, ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending ? (pendingText ?? "Saving…") : children}
    </Button>
  )
}

const CREDENTIALS = "gci:credentials"

/** Hand login details to the app-wide dialog. */
function showCredentials(message: string) {
  window.dispatchEvent(new CustomEvent(CREDENTIALS, { detail: message }))
}

/**
 * New login details, shown once in a dialog so they can be copied or written
 * down before closing. Mounted once for the whole app, so it stays open even
 * when the form that produced them disappears after a refresh (e.g. enrolling
 * an applicant removes the Enrol card).
 */
export function CredentialsHost() {
  const [message, setMessage] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const show = (event: Event) => {
      setMessage((event as CustomEvent<string>).detail)
      setCopied(false)
    }
    window.addEventListener(CREDENTIALS, show)
    return () => window.removeEventListener(CREDENTIALS, show)
  }, [])
  return (
    <Dialog open={message !== null} onOpenChange={(open) => !open && setMessage(null)}>
      {message !== null ? (
        <DialogContent
          size="sm"
          tone="success"
          icon={<KeyRound />}
          title="Login details"
          description="Copy these or write them down now; the password is not shown again. It must be changed at first sign-in."
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(message)
                    setCopied(true)
                  } catch {
                    toast.error("Could not copy. Select the text and copy it instead.")
                  }
                }}
              >
                {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
              </Button>
              <DialogClose asChild>
                <Button type="button">Done</Button>
              </DialogClose>
            </>
          }
        >
          <pre className="select-all whitespace-pre-wrap break-words rounded-md border border-emerald-200 bg-emerald-50 px-3 py-3 font-mono text-sm text-emerald-900">
            {message}
          </pre>
          <p className="mt-3 text-xs text-muted-foreground">Hand them over in person or by a private message, never on a group chat.</p>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
