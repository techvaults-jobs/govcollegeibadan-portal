import type { Metadata } from "next"
import Image from "next/image"
import { Printer } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { getCurrentTerm } from "@/lib/terms"
import { fullName } from "@/lib/utils"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { UrlSelect } from "@/components/forms/url-filters"
import { PrintButton } from "@/components/forms/print-button"
import { Avatar } from "@/components/ui/avatar"
import { photoUrl, photoVersions } from "@/lib/photos"

export const metadata: Metadata = { title: "ID Cards" }

/**
 * Student ID cards at the standard card size (85.6 × 54 mm), ten to an A4
 * sheet. Print on card stock, or on paper and laminate.
 */
export default async function IdCardsPage({ searchParams }: { searchParams: Promise<{ class?: string; student?: string }> }) {
  await requireCapability("students.manage")
  const params = await searchParams
  const [arms, term] = await Promise.all([prisma.classArm.findMany({ orderBy: [{ level: "asc" }, { arm: "asc" }] }), getCurrentTerm()])
  const where = params.student ? { id: params.student } : params.class ? { classArmId: params.class, status: "ACTIVE" as const } : null
  const students = where
    ? await prisma.student.findMany({
        where,
        include: {
          classArm: true,
          house: true,
          guardians: { where: { isPrimary: true }, include: { parent: { include: { user: true } } } },
        },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      })
    : []
  const photos = await photoVersions(
    "STUDENT",
    students.map((s) => s.id)
  )
  const session = term ? (await prisma.academicSession.findUnique({ where: { id: term.sessionId } }))?.name : null

  return (
    <div className="space-y-6">
      <div className="no-print space-y-4">
        <PageHeader
          back={{ href: "/students", label: "Students" }}
          title="Student ID Cards"
          description="Standard card size, ten to an A4 sheet. Print at 100% scale (not “fit to page”) on card stock, or print and laminate."
          actions={
            students.length ? (
              <PrintButton>
                <Printer /> Print {students.length} card{students.length === 1 ? "" : "s"}
              </PrintButton>
            ) : null
          }
        />
        <UrlSelect name="class" placeholder="Choose a class" options={arms.map((a) => ({ value: a.id, label: a.name }))} />
      </div>
      {students.length === 0 ? (
        <EmptyState title="Choose a class">Pick a class to print its cards, or print one from a student&apos;s profile.</EmptyState>
      ) : (
        <div className="grid justify-center gap-4 sm:grid-cols-[repeat(auto-fill,85.6mm)] print:grid-cols-[85.6mm_85.6mm] print:gap-[4mm]">
          {students.map((s) => {
            const parent = s.guardians[0]?.parent.user
            return (
              <article
                key={s.id}
                className="relative flex h-[54mm] w-[85.6mm] max-w-full flex-col overflow-hidden rounded-[3mm] border bg-white text-navy-900 shadow-sm [break-inside:avoid] print:shadow-none"
              >
                <header className="flex items-center gap-2 bg-navy px-3 py-1.5 text-white">
                  <Image loading="eager" src="/brand/shield.png" alt="" width={22} height={26} />
                  <div className="min-w-0 leading-tight">
                    <p className="font-heading text-[11px] font-bold uppercase tracking-wide">Government College Ibadan</p>
                    <p className="text-[7px] uppercase tracking-[0.2em] text-gold">Student identity card</p>
                  </div>
                </header>
                <div className="h-[1.2mm]" style={{ backgroundColor: s.house?.colour ?? "#BF9543" }} />
                <div className="flex flex-1 gap-3 px-3 py-2">
                  {photos.has(s.id) ? (
                    <Avatar
                      src={photoUrl("STUDENT", s.id, photos.get(s.id)!)}
                      initials=""
                      className="h-[26mm] w-[21mm] rounded border-navy/20"
                    />
                  ) : (
                    <div className="flex h-[26mm] w-[21mm] shrink-0 items-center justify-center rounded border-2 border-dashed border-navy/20 bg-navy-50 font-heading text-xl font-bold text-navy/50">
                      {s.firstName[0]}
                      {s.lastName[0]}
                    </div>
                  )}
                  <dl className="min-w-0 flex-1 space-y-0.5 text-[8px] leading-tight">
                    <p className="truncate font-heading text-[12px] font-bold uppercase text-navy">{fullName(s)}</p>
                    <Row label="Adm. no." value={s.admissionNo} mono />
                    <Row label="Class" value={s.classArm?.name ?? "—"} />
                    <Row label="House" value={s.house?.name ?? "—"} />
                    <Row label="Status" value={s.isBoarder ? "Boarder" : "Day student"} />
                    {s.bloodGroup ? <Row label="Blood group" value={s.bloodGroup} /> : null}
                    {parent?.phone ? <Row label="Emergency" value={parent.phone} /> : null}
                  </dl>
                </div>
                <footer className="flex items-center justify-between bg-gold-50 px-3 py-1 text-[7px] text-navy">
                  <span className="italic">Learning to Serve</span>
                  <span>{session ? `Valid for ${session} session` : "Government College Ibadan"}</span>
                </footer>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex gap-1">
      <dt className="w-[14mm] shrink-0 text-navy/60">{label}</dt>
      <dd className={`truncate font-semibold ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  )
}
