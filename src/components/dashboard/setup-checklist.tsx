import Link from "next/link"
import { CheckCircle2, ChevronRight, Circle, Rocket } from "lucide-react"
import type { UserRole } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { can } from "@/lib/roles"
import { getCurrentTerm, getSettings } from "@/lib/terms"
import { paystackConfigured } from "@/lib/paystack"

type Step = { done: boolean; title: string; hint: string; href: string; show: boolean }

/**
 * The first-run guide for the people who set the school up. Each step checks
 * the real data, ticks itself off when done, and the card disappears once
 * everything is in place.
 */
export async function SetupChecklist({ role }: { role: UserRole }) {
  if (!can(role, "settings.manage")) return null
  const term = await getCurrentTerm()
  const [staff, teachers, armsWithoutTeacher, students, fees, invoices, settings] = await Promise.all([
    prisma.user.count({ where: { role: { notIn: ["PARENT", "STUDENT", "SUPER_ADMIN"] }, isActive: true } }),
    prisma.classSubject.count({ where: { teacherId: { not: null } } }),
    prisma.classArm.count({ where: { formTeacherId: null } }),
    prisma.student.count({ where: { status: "ACTIVE" } }),
    term ? prisma.feeItem.count({ where: { termId: term.id } }) : 0,
    term ? prisma.invoice.count({ where: { termId: term.id } }) : 0,
    getSettings(),
  ])

  const steps: Step[] = [
    {
      done: staff > 0,
      title: "Create staff logins",
      hint: "Principal, bursar, teachers, house masters, store and buttery staff.",
      href: "/staff",
      show: can(role, "staff.manage"),
    },
    {
      done: !!term?.startsOn && !!term?.endsOn,
      title: "Set the current term's dates",
      hint: term ? "Start, end and next-term dates appear on report cards." : "Create the session and mark the current term.",
      href: "/sessions",
      show: can(role, "sessions.manage"),
    },
    {
      done: armsWithoutTeacher === 0 && teachers > 0,
      title: "Assign form and subject teachers",
      hint: armsWithoutTeacher
        ? `${armsWithoutTeacher} classes have no form teacher yet.`
        : "Only the assigned teacher can enter a subject's scores.",
      href: "/classes",
      show: can(role, "classes.manage"),
    },
    {
      done: students > 0,
      title: "Admit students",
      hint: "Import the whole school from a spreadsheet, or add students one by one.",
      href: "/students/import",
      show: can(role, "students.import"),
    },
    {
      done: fees > 0,
      title: "Set this term's fees and levies",
      hint: "Tuition, boarding, PTA and other levies, by class and boarding status.",
      href: "/fees",
      show: can(role, "fees.manage"),
    },
    {
      done: invoices > 0,
      title: "Bill students",
      hint: "Creates each student's invoice so parents can pay.",
      href: "/fees",
      show: can(role, "fees.manage"),
    },
    {
      done: paystackConfigured(),
      title: "Connect Paystack",
      hint: "Add the school's Paystack keys on Railway so parents can pay online.",
      href: "/settings",
      show: can(role, "fees.manage"),
    },
    {
      done: !!settings.bankAccountNumber,
      title: "Add bank details for transfers",
      hint: "Shown to parents who prefer to pay into the school account.",
      href: "/settings",
      show: can(role, "fees.manage"),
    },
  ].filter((s) => s.show)

  const done = steps.filter((s) => s.done).length
  if (steps.length === 0 || done === steps.length) return null
  const next = steps.find((s) => !s.done)

  return (
    <section className="surface-card overflow-hidden">
      <div className="flex items-center gap-3 bg-navy px-4 py-4 text-white sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Rocket className="h-5 w-5 text-gold" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-lg font-bold leading-tight">Get the portal ready</p>
          <p className="text-xs text-white/70">
            {done} of {steps.length} done{next ? ` · Next: ${next.title.toLowerCase()}` : ""}
          </p>
        </div>
        <span className="hidden font-heading text-2xl font-bold text-gold sm:block">{Math.round((done / steps.length) * 100)}%</span>
      </div>
      <div className="h-1.5 bg-navy-50">
        <div className="h-full bg-gold transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ul className="divide-y">
        {steps.map((step) => (
          <li key={step.title}>
            <Link href={step.href} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 sm:px-5">
              {step.done ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="h-5 w-5 shrink-0 text-muted-foreground/50" />
              )}
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${step.done ? "text-muted-foreground line-through" : "text-navy"}`}>
                  {step.title}
                </span>
                {!step.done ? <span className="block text-xs text-muted-foreground">{step.hint}</span> : null}
              </span>
              {!step.done ? <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
