/**
 * Access check: signs in as each demo role against a running portal and
 * confirms every role reaches exactly the menu pages it is given, and is
 * turned away from every other one. Needs the demo data (npm run db:seed-demo).
 *
 *   BASE_URL=http://localhost:3000 npm run check:access   (never against production)
 */
import { NAV } from "../src/components/layout/nav"

const BASE = process.env.BASE_URL ?? "http://localhost:3000"
const PASSWORD = process.env.DEMO_PASSWORD ?? "Demo-GCI-2026"
const USERS: Record<string, string> = {
  PRINCIPAL: "principal@gci.demo",
  BURSAR: "bursar@gci.demo",
  TEACHER: "teacher@gci.demo",
  HOUSE_MASTER: "housemaster@gci.demo",
  STORE_KEEPER: "store@gci.demo",
  BUTTERY_OPERATOR: "buttery@gci.demo",
  NURSE: "nurse@gci.demo",
  SECURITY: "security@gci.demo",
  LIBRARIAN: "librarian@gci.demo",
  PARENT: "parent@gci.demo",
  STUDENT: "gci/2026/0001",
}

async function signIn(identifier: string) {
  const jar = new Map<string, string>()
  const keep = (res: Response) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";")
      const i = pair.indexOf("=")
      jar.set(pair.slice(0, i), pair.slice(i + 1))
    }
  }
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ")
  let res = await fetch(`${BASE}/api/auth/csrf`)
  keep(res)
  const { csrfToken } = await res.json()
  res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie() },
    body: new URLSearchParams({ csrfToken, identifier, password: PASSWORD, json: "true" }),
  })
  keep(res)
  if (![...jar.keys()].some((k) => k.includes("session-token"))) throw new Error(`Could not sign in as ${identifier}`)
  return cookie
}

async function main() {
  const pages = NAV.flatMap((section) => section.items)
  const failures: string[] = []
  let checked = 0
  for (const [role, identifier] of Object.entries(USERS)) {
    const cookie = await signIn(identifier)
    for (const page of pages) {
      const allowed = page.roles.includes(role as never)
      const res = await fetch(`${BASE}${page.href}`, { headers: { cookie: cookie() }, redirect: "manual" })
      const body = res.status === 200 ? await res.text() : ""
      // Pages stream, so a refusal can arrive inside a 200 as a redirect or not-found marker.
      const refused = res.status >= 300 || body.includes("dashboard?denied=1") || body.includes("NEXT_HTTP_ERROR_FALLBACK;404")
      const broken = res.status >= 500 || body.includes("Something went wrong")
      checked++
      if (broken) failures.push(`${role} ${page.href}: error (${res.status})`)
      else if (allowed && refused) failures.push(`${role} ${page.href}: refused, but it is in their menu`)
      else if (!allowed && !refused) failures.push(`${role} ${page.href}: reached, but it is not theirs`)
    }
  }
  console.log(failures.length ? failures.join("\n") : `✓ ${checked} role and page combinations behave as the menu says`)
  process.exit(failures.length ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
