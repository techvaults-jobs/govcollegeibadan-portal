"use client"

import { SessionProvider } from "next-auth/react"
import { Toaster } from "sonner"
import { CredentialsHost } from "@/components/forms/action-form"

/**
 * Toasts in the school's style: a white card with a coloured bar for the
 * outcome, below the header (on phones too, clear of the bottom tab bar).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <CredentialsHost />
      <Toaster
        position="top-right"
        closeButton
        offset={{ top: 76, right: 20 }}
        mobileOffset={{ top: 68, left: 12, right: 12 }}
        visibleToasts={3}
        toastOptions={{
          classNames: {
            toast:
              "!rounded-xl !border !border-border !bg-card !text-foreground !shadow-xl !border-l-4 font-sans !items-start !gap-3 !py-3.5",
            title: "!font-semibold !text-navy !text-sm !leading-snug whitespace-pre-line",
            description: "!text-muted-foreground",
            closeButton: "!bg-card !border-border !text-muted-foreground hover:!text-foreground",
            success: "!border-l-emerald-600 [&_[data-icon]]:!text-emerald-600",
            error: "!border-l-maroon [&_[data-icon]]:!text-maroon",
            warning: "!border-l-gold [&_[data-icon]]:!text-gold",
            info: "!border-l-navy [&_[data-icon]]:!text-navy",
          },
        }}
      />
    </SessionProvider>
  )
}
