"use client"

import Image from "next/image"
import { useEffect, useState, useSyncExternalStore } from "react"
import { Download, Share, X } from "lucide-react"
import { Button } from "@/components/ui/button"

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Registers the service worker in production. Keeps the app installable and the offline page available. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return
    navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("[sw] registration failed", error))
  }, [])
  return null
}

/** On sign-out, forget the pages cached for offline reading: they belong to this person. */
export function clearOfflinePages() {
  navigator.serviceWorker?.controller?.postMessage("clear-pages")
}

const DISMISS_KEY = "gci-install-dismissed"

const noSubscribe = () => () => {}

/** Not already installed, and not waved away before. */
function installEligible() {
  let dismissed = false
  try {
    dismissed = localStorage.getItem(DISMISS_KEY) === "1"
  } catch {}
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone
  return !dismissed && !standalone
}

/**
 * "Install the app" card for phones: Android gets the browser's own install
 * prompt; iPhone gets the two taps Safari needs (Share, Add to Home Screen).
 */
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  const [dismissedNow, setDismissedNow] = useState(false)
  // Read once from the browser; the server always renders nothing here.
  const eligible = useSyncExternalStore(noSubscribe, installEligible, () => false)
  const ios = useSyncExternalStore(
    noSubscribe,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false
  )
  const hidden = dismissedNow || !eligible

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvent(e as InstallEvent)
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    return () => window.removeEventListener("beforeinstallprompt", onPrompt)
  }, [])

  const dismiss = () => {
    setDismissedNow(true)
    try {
      localStorage.setItem(DISMISS_KEY, "1")
    } catch {}
  }

  if (hidden || (!event && !ios)) return null
  return (
    <div className="no-print surface-card flex items-start gap-3 border-l-4 border-l-gold p-4 lg:hidden">
      <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl" />
      <div className="flex-1 text-sm">
        <p className="font-semibold text-navy">Install the GCI Portal</p>
        {event ? (
          <p className="text-muted-foreground">Open it from your home screen like any app, even on a slow connection.</p>
        ) : (
          <p className="text-muted-foreground">
            Tap <Share className="inline h-4 w-4" /> Share, then <strong>Add to Home Screen</strong>.
          </p>
        )}
        {event ? (
          <Button
            size="sm"
            className="mt-2"
            onClick={async () => {
              await event.prompt()
              await event.userChoice
              dismiss()
            }}
          >
            <Download /> Install
          </Button>
        ) : null}
      </div>
      <button onClick={dismiss} aria-label="Dismiss" className="text-muted-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
