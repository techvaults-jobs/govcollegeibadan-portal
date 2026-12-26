import Image from "next/image"
import Link from "next/link"
import { ArrowRight, BedDouble, CreditCard, FileSpreadsheet, Mail, MapPin, Phone, Receipt, ShoppingBag } from "lucide-react"
import { Brand } from "@/components/layout/brand"
import { Button } from "@/components/ui/button"
import { getCurrentUser } from "@/lib/session"

const SERVICES = [
  {
    icon: Receipt,
    title: "School Fees & Levies",
    body: "Pay tuition, hostel, PTA and development levies online with your card, bank transfer or USSD through Paystack.",
  },
  {
    icon: FileSpreadsheet,
    title: "Result Sheets",
    body: "Each term's report card with scores, grades, class position and the principal's remarks, ready to print.",
  },
  {
    icon: BedDouble,
    title: "Hostel Checklist",
    body: "Once hostel fees are paid, see the full list of items your son must bring at resumption.",
  },
  {
    icon: ShoppingBag,
    title: "School Store",
    body: "Order uniforms, sportswear, textbooks and stationery, and collect them at the store.",
  },
  {
    icon: CreditCard,
    title: "Buttery Card",
    body: "A cashless card for boarders. Top it up from home, set a daily limit and see every purchase.",
  },
]

export default async function HomePage() {
  const user = await getCurrentUser()
  return (
    <div className="min-h-screen bg-background">
      {/* Top bar, as on governmentcollegeibadan.com */}
      <div className="bg-navy text-white" role="complementary" aria-label="Contact">
        <div className="container flex h-10 items-center justify-between text-xs">
          <span className="hidden items-center gap-2 sm:flex">
            <Mail className="h-3.5 w-3.5 text-gold" /> governmentcollegeibadan@gmail.com
          </span>
          <span className="flex items-center gap-2">
            <Phone className="h-3.5 w-3.5 text-gold" /> 0706 426 0031
          </span>
        </div>
      </div>

      <header className="border-b bg-card">
        <div className="container flex h-20 items-center justify-between">
          <Brand />
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <a href="https://governmentcollegeibadan.com/">Main website</a>
            </Button>
            <Button asChild variant="outline" className="hidden sm:inline-flex">
              <Link href="/apply">Apply for admission</Link>
            </Button>
            <Button asChild>
              <Link href={user ? "/dashboard" : "/login"}>{user ? "Open portal" : "Sign in"}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <Image src="/brand/campus.jpg" alt="Government College Ibadan" fill className="object-cover" priority sizes="100vw" />
          <div className="absolute inset-0 bg-gradient-to-r from-navy-900/95 via-navy/85 to-maroon/60" />
          <div className="container relative py-20 text-white sm:py-28">
            <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold">Learning to Serve · Founded AD 1929</p>
            <h1 className="mt-4 max-w-2xl font-heading text-4xl font-bold leading-tight sm:text-5xl">
              Welcome to the Government College Ibadan Portal
            </h1>
            <p className="mt-5 max-w-xl text-lg text-white/85">
              One place for parents, students and staff: fees and levies, results, boarding, the school store and the buttery card.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href={user ? "/dashboard" : "/login"}>
                  {user ? "Go to my dashboard" : "Sign in to the portal"} <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="gold">
                <Link href={user ? "/my/fees" : "/login?callbackUrl=/my/fees"}>Pay school fees</Link>
              </Button>
            </div>
          </div>
        </section>

        <div className="h-2 bg-gold" />

        <section className="container py-16">
          <h2 className="gold-rule text-3xl font-bold text-navy">What you can do here</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <div key={service.title} className="surface-card p-6">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-maroon text-white">
                  <service.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-xl font-bold text-navy">{service.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{service.body}</p>
              </div>
            ))}
            <div className="surface-card flex flex-col justify-between bg-navy p-6 text-white">
              <div>
                <h3 className="text-xl font-bold">Need help?</h3>
                <p className="mt-2 text-sm text-white/80">
                  For logins, payment questions or a lost buttery card, contact the bursary or the ICT office.
                </p>
              </div>
              <a href="tel:08067833588" className="mt-4 inline-flex items-center gap-2 font-semibold text-gold">
                <Phone className="h-4 w-4" /> 0806 783 3588
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-navy-900 text-white/80">
        <div className="container grid gap-8 py-12 sm:grid-cols-3">
          <div>
            <Brand light />
            <p className="mt-4 text-sm">
              A foremost secondary school for boys, renowned for academic excellence, character building and sports.
            </p>
          </div>
          <div className="text-sm">
            <p className="font-heading text-lg font-bold text-white">Contact</p>
            <p className="mt-3 flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 text-gold" /> Abeokuta Express Road, Apata, Ibadan
            </p>
            <p className="mt-2 flex items-center gap-2">
              <Phone className="h-4 w-4 text-gold" /> 0806 783 3588
            </p>
            <p className="mt-2 flex items-center gap-2">
              <Mail className="h-4 w-4 text-gold" /> governmentcollegeibadan@gmail.com
            </p>
          </div>
          <div className="text-sm">
            <p className="font-heading text-lg font-bold text-white">Quick links</p>
            <ul className="mt-3 space-y-2">
              <li>
                <a className="hover:text-gold" href="https://governmentcollegeibadan.com/the-school/">
                  The School
                </a>
              </li>
              <li>
                <a className="hover:text-gold" href="https://governmentcollegeibadan.com/application-process/">
                  Admission
                </a>
              </li>
              <li>
                <a className="hover:text-gold" href="https://governmentcollegeibadan.com/houses/">
                  Houses
                </a>
              </li>
              <li>
                <a className="hover:text-gold" href="https://governmentcollegeibadan.com/contact/">
                  Contact
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-white/75">
          © {new Date().getFullYear()} Government College Ibadan. All rights reserved. · Portal by Techvaults
        </div>
      </footer>
    </div>
  )
}
