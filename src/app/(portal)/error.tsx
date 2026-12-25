"use client"

import { ErrorScreen } from "@/components/layout/error-screen"

export default function PortalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} />
}
