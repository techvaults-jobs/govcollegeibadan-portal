/*
 * GCI Portal service worker.
 *
 * - Pages: network first. If the network is down, the last copy of that page
 *   is shown, or the offline page. Pages hold personal data, so only pages the
 *   person already opened on this device are kept, and they are wiped on sign-out.
 * - Built assets (/_next/static, /brand, /icons): cache first; their names
 *   change with every release, so a stale copy is never served.
 * - Anything else (POST, server actions, /api, Paystack) goes straight to the
 *   network and is never cached: money and saves must always be live.
 */
const VERSION = "gci-v1"
const STATIC = `${VERSION}-static`
const PAGES = `${VERSION}-pages`
const OFFLINE = "/offline.html"
const PRECACHE = [OFFLINE, "/brand/shield.png", "/icons/icon-192.png", "/manifest.webmanifest"]

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(PRECACHE)))
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener("message", (event) => {
  if (event.data === "clear-pages") event.waitUntil(caches.delete(PAGES))
})

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/payments/") || request.headers.has("next-action")) return

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              caches.open(STATIC).then((cache) => cache.put(request, copy))
            }
            return response
          })
      )
    )
    return
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic" && !url.pathname.startsWith("/login")) {
            const copy = response.clone()
            caches.open(PAGES).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match(OFFLINE)))
    )
  }
})
