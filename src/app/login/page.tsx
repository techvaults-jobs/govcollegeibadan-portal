import type { Metadata } from "next"
import Image from "next/image"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { getCurrentUser } from "@/lib/session"
import { Brand } from "@/components/layout/brand"
import { LoginForm } from "./login-form"

export const metadata: Metadata = { title: "Sign in" }

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard")
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden lg:block" role="complementary" aria-label="About the school">
        <Image src="/brand/campus.jpg" alt="Government College Ibadan campus" fill className="object-cover" priority sizes="50vw" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-900/95 via-navy/70 to-maroon/40" />
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold">Founded AD 1929</p>
          <h2 className="mt-3 max-w-md font-heading text-4xl font-bold leading-tight">School of our pride, built on the rock.</h2>
          <p className="mt-4 max-w-md text-white/80">
            Pay fees and levies, check results, prepare for resumption, shop for uniforms and books, and load your son&apos;s buttery card —
            all in one place.
          </p>
        </div>
      </div>
      <main className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Brand />
          <h1 className="gold-rule mt-10 text-3xl font-bold text-navy">Sign in to the portal</h1>
          <p className="mt-3 text-sm text-muted-foreground">Parents and staff use their email. Students use their admission number.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="mt-8 text-xs text-muted-foreground">
            Forgot your password? Contact the school ICT office or the bursary on{" "}
            <a className="text-secondary underline" href="tel:07064260031">
              0706 426 0031
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  )
}
