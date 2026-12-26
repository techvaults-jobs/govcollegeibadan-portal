"use client"

import * as React from "react"
import { useActionState, useEffect, useRef } from "react"
import { useFormStatus } from "react-dom"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button, type ButtonProps } from "@/components/ui/button"
import type { ActionState } from "@/lib/action-state"

type Props = {
  action: (state: ActionState, form: FormData) => Promise<ActionState>
  children: React.ReactNode
  className?: string
  /** Clear the fields after a success (a new record form). */
  resetOnSuccess?: boolean
  onSuccess?: (state: NonNullable<ActionState>) => void
  /** Ask before sending, for things that cannot be undone. */
  confirm?: string
  /** Keep the success message on screen (new logins and passwords to copy down). */
  inlineResult?: boolean
}

/** A form wired to a server action: shows the answer as a toast and keeps the button busy while it works. */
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
      if (result?.ok) toast.success(result.message)
      else if (result) toast.error(result.message)
      return result
    },
    [action]
  )
  const [state, formAction] = useActionState(safeAction, null)
  const formRef = useRef<HTMLFormElement>(null)
  const onSuccessRef = useRef(onSuccess)
  useEffect(() => {
    onSuccessRef.current = onSuccess
  })

  useEffect(() => {
    if (!state?.ok) return
    if (resetOnSuccess) formRef.current?.reset()
    onSuccessRef.current?.(state)
  }, [state, resetOnSuccess])

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault()
      }}
    >
      {children}
      {inlineResult && state?.ok ? (
        <div
          role="status"
          className="mt-3 select-all whitespace-pre-line rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono text-sm text-emerald-900"
        >
          {state.message}
        </div>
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
