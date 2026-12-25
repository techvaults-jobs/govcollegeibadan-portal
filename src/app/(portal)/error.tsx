"use client"

import { Button } from "@/components/ui/button"

export default function PortalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="surface-card mx-auto mt-10 max-w-lg p-8 text-center">
      <h2 className="text-2xl font-bold text-navy">Something went wrong</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        The page could not load. Your data is safe. Try again, and if it keeps happening, contact the ICT office.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  )
}
