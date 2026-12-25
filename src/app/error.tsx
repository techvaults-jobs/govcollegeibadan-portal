"use client"

import { ErrorScreen } from "@/components/layout/error-screen"

export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-screen bg-background py-10">
      <ErrorScreen {...props} home="/" />
    </div>
  )
}
