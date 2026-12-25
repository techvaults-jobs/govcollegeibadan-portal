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
  const safeAction = React.useCallback(
    async (prev: ActionState, form: FormData): Promise<ActionState> => {
      try {
        return await action(prev, form)
      } catch (error) {
        const offline = typeof navigator !== "undefined" && !navigator.onLine
        if (offline || (error instanceof TypeError && /fetch|network/i.test(error.message))) {
          return { ok: false, message: "You appear to be offline. Nothing was saved; check your connection and try again.", at: Date.now() }
        }
        throw error
      }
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
    if (!state) return
    if (state.ok) {
      toast.success(state.message)
      if (resetOnSuccess) formRef.current?.reset()
      onSuccessRef.current?.(state)
    } else {
      toast.error(state.message)
    }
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
