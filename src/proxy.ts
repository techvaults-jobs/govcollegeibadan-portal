import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

/**
 * Tells each page which address it is answering, on a header, so the portal
 * layout can send someone who must change their password to /account without
 * looping. Only the messenger: every decision stays on the server.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set("x-pathname", request.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|brand|icons|sw.js|offline.html|manifest.webmanifest|favicon.ico).*)"],
}
