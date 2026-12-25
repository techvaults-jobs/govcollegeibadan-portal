"use client"

import { useSyncExternalStore } from "react"
import { WifiOff } from "lucide-react"

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

/** A strip across the top while the device has no connection, so nobody wonders why Save does nothing. */
export function NetworkBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  )
  if (online) return null
  return (
    <div
      role="status"
      className="no-print sticky top-0 z-[60] flex items-center justify-center gap-2 bg-maroon px-4 py-2 text-center text-sm font-medium text-white"
    >
      <WifiOff className="h-4 w-4" /> You are offline. Pages you opened before still show; saving waits until you reconnect.
    </div>
  )
}
