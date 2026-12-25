"use client"

import Link from "next/link"
import { useEffect } from "react"
import { AlertTriangle, RotateCcw, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * What anyone sees when a page fails. It says what happened in plain words,
 * offers the two things that usually fix it (try again, go home), and shows a
 * reference that matches the server log line, so ICT can find the cause.
 */
export function ErrorScreen({
  error,
  reset,
  home = "/dashboard",
}: {
  error: Error & { digest?: string }
  reset: () => void
  home?: string
}) {
  useEffect(() => {
    console.error("[page error]", error.digest ?? "", error)
  }, [error])
  const offline = typeof navigator !== "undefined" && !navigator.onLine
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-maroon-50 text-maroon">
        {offline ? <WifiOff className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
      </span>
      <h1 className="mt-5 font-heading text-2xl font-bold text-navy">{offline ? "You are offline" : "This page could not load"}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {offline
          ? "Check your internet connection, then try again. Nothing you saved earlier is lost."
          : "Something went wrong on our side. Your records are safe. Please try again; if it keeps happening, contact the school ICT office with the reference below."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>
          <RotateCcw /> Try again
        </Button>
        <Button asChild variant="outline">
          <Link href={home}>Go to dashboard</Link>
        </Button>
      </div>
      {error.digest ? <p className="mt-6 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
    </div>
  )
}
