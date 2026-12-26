import type { Metadata } from "next"
import Image from "next/image"
import { notFound } from "next/navigation"
import { Printer } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { requireCapability } from "@/lib/session"
import { getCurrentTerm } from "@/lib/terms"
import { formatDate, lagosToday, schoolDay } from "@/lib/utils"
import { levelLabel } from "@/lib/options"
import { PrintButton } from "@/components/forms/print-button"

export const metadata: Metadata = { title: "Admission letter" }

export default async function AdmissionLetterPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("admissions.manage")
  const { id } = await params
  const app = await prisma.application.findUnique({ where: { id } })
  if (!app || !["ADMITTED", "ENROLLED"].includes(app.status)) notFound()
  const [term, student] = await Promise.all([
    getCurrentTerm(),
    app.studentId ? prisma.student.findUnique({ where: { id: app.studentId }, include: { classArm: true } }) : null,
  ])
  const resumption = term?.nextTermBegins ?? term?.startsOn ?? null
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end">
        <PrintButton>
          <Printer /> Print letter
        </PrintButton>
      </div>
      <article className="mx-auto max-w-3xl bg-white px-6 py-8 text-[14px] leading-relaxed text-navy-900 shadow-sm sm:px-12 sm:py-10 print:shadow-none">
        <header className="flex items-center gap-4 border-b-4 border-maroon pb-4">
          <Image src="/brand/shield.png" alt="" width={64} height={74} loading="eager" />
          <div>
            <p className="font-heading text-2xl font-bold uppercase tracking-wide text-navy">Government College Ibadan</p>
            <p className="text-xs text-muted-foreground">Abeokuta Express Road, Apata, Ibadan, Oyo State · Learning to Serve · Est. 1929</p>
          </div>
        </header>
        <div className="mt-6 flex justify-between text-sm">
          <p>
            {app.parentName}
            {app.address ? <span className="block whitespace-pre-line text-muted-foreground">{app.address}</span> : null}
          </p>
          <p className="text-right">
            {formatDate(schoolDay(lagosToday()))}
            <span className="block text-muted-foreground">Ref: {app.number}</span>
          </p>
        </div>
        <h1 className="mt-8 font-heading text-lg font-bold uppercase tracking-wide text-navy">
          Offer of admission: {app.firstName} {app.otherNames ?? ""} {app.lastName}
        </h1>
        <p className="mt-4">Dear {app.parentName},</p>
        <p className="mt-3">
          We are pleased to offer{" "}
          <strong>
            {app.firstName} {app.lastName}
          </strong>{" "}
          admission into <strong>{student?.classArm?.name ?? levelLabel(app.level)}</strong> at Government College Ibadan as a{" "}
          <strong>{app.boarder ? "boarding" : "day"}</strong> student
          {app.score != null ? `, following a score of ${app.score} in the entrance examination` : ""}.
        </p>
        {student ? (
          <p className="mt-3">
            {app.firstName}&apos;s admission number is <strong>{student.admissionNo}</strong>. Login details for the school portal are given
            separately by the school office.
          </p>
        ) : null}
        <p className="mt-3">To accept this offer, please:</p>
        <ol className="ml-6 mt-2 list-decimal space-y-1">
          <li>Complete the acceptance form at the school office within two weeks of this letter.</li>
          <li>Pay the first term&apos;s fees; the bill will appear in the school portal once {app.firstName} is enrolled.</li>
          <li>Bring {app.firstName}&apos;s birth certificate, last school report and four passport photographs.</li>
          {app.boarder ? (
            <li>Prepare every item on the boarder&apos;s list, which opens in the portal once the hostel fee is paid.</li>
          ) : null}
        </ol>
        {resumption ? (
          <p className="mt-3">
            School resumes on <strong>{formatDate(resumption)}</strong>.
          </p>
        ) : null}
        <p className="mt-3">We look forward to welcoming {app.firstName} to the Government College family.</p>
        <p className="mt-8">Yours faithfully,</p>
        <div className="mt-12 w-64 border-t pt-1 text-sm">
          The Principal
          <span className="block text-muted-foreground">Government College Ibadan</span>
        </div>
      </article>
    </div>
  )
}
