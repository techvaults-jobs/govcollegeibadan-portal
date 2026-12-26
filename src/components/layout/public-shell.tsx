import Link from "next/link"
import { Brand } from "@/components/layout/brand"
import { Button } from "@/components/ui/button"

/** The frame for public pages (admissions): the crest, a way home, and the school's details. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b bg-card">
        <div className="container flex h-16 items-center justify-between gap-3 sm:h-20">
          <Brand compact />
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Admissions">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/apply/status">Check an application</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
          </nav>
        </div>
        <div className="h-1 bg-gradient-to-r from-maroon via-maroon to-navy" />
      </header>
      <main className="container flex-1 py-8 sm:py-12">{children}</main>
      <footer className="bg-navy-900 py-5 text-center text-xs text-white/75">
        Government College Ibadan · Abeokuta Express Road, Apata, Ibadan · governmentcollegeibadan@gmail.com · 0706 426 0031
      </footer>
    </div>
  )
}
