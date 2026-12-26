"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

type Tone = "default" | "danger" | "success"

const TONE: Record<Tone, string> = {
  default: "bg-navy-50 text-navy",
  danger: "bg-red-50 text-red-700",
  success: "bg-emerald-50 text-emerald-700",
}

/**
 * The portal's one dialog. A centred card on wider screens; a sheet that rises
 * from the bottom on phones, within thumb reach. Focus is held inside while it
 * is open, Escape or a tap outside closes it, and the page behind does not
 * scroll. Put buttons in `footer` so they stay visible when the body scrolls.
 */
export function DialogContent({
  className,
  children,
  title,
  description,
  icon,
  tone = "default",
  footer,
  size = "md",
  hideClose,
}: {
  className?: string
  children?: React.ReactNode
  title: string
  description?: React.ReactNode
  /** A small symbol beside the title, coloured by `tone`. */
  icon?: React.ReactNode
  tone?: Tone
  footer?: React.ReactNode
  size?: "sm" | "md" | "lg"
  hideClose?: boolean
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-900/55 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        // A type-to-search list floats outside the dialog; picking from it must not close the dialog.
        onInteractOutside={(event) => {
          if ((event.target as Element | null)?.closest?.("[data-combobox-list]")) event.preventDefault()
        }}
        className={cn(
          "fixed z-50 flex max-h-[92dvh] w-full flex-col overflow-hidden bg-card shadow-2xl outline-none",
          // Phones: a bottom sheet.
          "inset-x-0 bottom-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)] data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom",
          // Wider screens: a centred card.
          "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border sm:pb-0 sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95",
          size === "sm" ? "sm:max-w-md" : size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg",
          "duration-200",
          className
        )}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted sm:hidden" aria-hidden />
        <div className="flex items-start gap-4 px-5 pb-2 pt-4 sm:px-6 sm:pt-6">
          {icon ? (
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full [&_svg]:h-5 [&_svg]:w-5", TONE[tone])}>
              {icon}
            </span>
          ) : null}
          <div className="min-w-0 flex-1 pt-0.5">
            <DialogPrimitive.Title className="font-heading text-lg font-bold leading-snug text-navy sm:text-xl">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
          </div>
          {hideClose ? null : (
            <DialogPrimitive.Close
              className="-mr-2 -mt-1 rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          )}
        </div>
        {children ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-2 sm:px-6">{children}</div> : null}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t bg-muted/30 px-5 py-4 sm:flex-row sm:justify-end sm:px-6 [&>*]:max-sm:w-full">
            {footer}
          </div>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
