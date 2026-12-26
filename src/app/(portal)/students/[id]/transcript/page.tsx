import type { Metadata } from "next"
import Image from "next/image"
import { notFound } from "next/navigation"
import { Printer } from "lucide-react"
import { requireUser, canSeeStudent, familyStudentIds } from "@/lib/session"
import { loadTranscript } from "@/lib/transcript"
import { formatDate, fullName, ordinal } from "@/lib/utils"
import { PageHeader } from "@/components/layout/page-header"
import { PrintButton } from "@/components/forms/print-button"
import { EmptyState } from "@/components/layout/page-header"

export const metadata: Metadata = { title: "Transcript" }

const PROMOTION: Record<string, string> = {
  PROMOTED: "Promoted",
  PROMOTED_ON_TRIAL: "Promoted on trial",
  REPEAT: "Repeated the class",
  GRADUATING: "Graduated",
}
const TERMS = ["1st term", "2nd term", "3rd term"]

export default async function TranscriptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  if (!(await canSeeStudent(user, id))) notFound()
  const family = (await familyStudentIds(user)) !== null
  const data = await loadTranscript(id, family)
  if (!data) notFound()
  const { student, sessions } = data

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title={`Transcript · ${fullName(student)}`}
          description={
            family
              ? "Every published report card, session by session."
              : "Every report card, session by session. Families see published terms only."
          }
          back={family ? { href: "/my/results", label: "Results" } : { href: `/students/${student.id}`, label: "Student profile" }}
          actions={
            sessions.length ? (
              <PrintButton>
                <Printer /> Print transcript
              </PrintButton>
            ) : null
          }
        />
      </div>
      {sessions.length === 0 ? (
        <EmptyState title="No results yet">Report cards appear here once they are compiled{family ? " and published" : ""}.</EmptyState>
      ) : (
        <article className="mx-auto max-w-4xl bg-white text-[13px] text-navy-900 shadow-sm print:shadow-none">
          <header className="flex items-center gap-4 border-b-4 border-maroon bg-navy px-4 py-4 text-white sm:px-6">
            <Image loading="eager" src="/brand/shield.png" alt="" width={52} height={60} className="h-12 w-auto sm:h-[60px]" />
            <div className="min-w-0 flex-1">
              <p className="font-heading text-lg font-bold uppercase tracking-wide sm:text-2xl">Government College Ibadan</p>
              <p className="text-xs text-white/80">Abeokuta Express Road, Apata, Ibadan · Learning to Serve</p>
            </div>
            <p className="hidden font-heading text-lg font-bold text-gold sm:block">TRANSCRIPT</p>
          </header>
          <section className="grid grid-cols-2 gap-x-6 gap-y-2 border-b px-4 py-4 sm:grid-cols-4 sm:px-6">
            <Info label="Name" value={fullName(student)} />
            <Info label="Admission no." value={student.admissionNo} />
            <Info label="Admitted" value={formatDate(student.admittedOn)} />
            <Info
              label={student.status === "ACTIVE" ? "Current class" : student.status === "GRADUATED" ? "Graduated" : "Left"}
              value={
                student.status === "ACTIVE"
                  ? (student.classArm?.name ?? "—")
                  : `${formatDate(student.leftOn)}${student.leftClass ? ` · ${student.leftClass}` : ""}`
              }
            />
          </section>
          {sessions.map((s) => (
            <section key={s.session.id} className="border-b px-4 py-4 [break-inside:avoid] sm:px-6">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-heading text-base font-bold uppercase text-navy">
                  {s.session.name} session · {s.className}
                </h2>
                {s.promotion ? <span className="text-xs font-semibold uppercase text-maroon">{PROMOTION[s.promotion]}</span> : null}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-center print:min-w-0">
                  <thead>
                    <tr className="bg-navy-50 text-[11px] uppercase text-navy">
                      <th className="border px-2 py-1.5 text-left">Subject</th>
                      {TERMS.map((t) => (
                        <th key={t} className="border px-1">
                          {t}
                        </th>
                      ))}
                      <th className="border px-1">Average</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.subjects.map((sub) => (
                      <tr key={sub.name}>
                        <td className="border px-2 py-1 text-left font-medium">{sub.name}</td>
                        {sub.marks.map((m, i) => (
                          <td key={i} className="border">
                            {m ? (
                              <>
                                {m.total} <span className="text-[11px] text-muted-foreground">{m.grade}</span>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        ))}
                        <td className="border font-bold">{sub.average != null ? sub.average.toFixed(1) : "—"}</td>
                      </tr>
                    ))}
                    <tr className="bg-muted/40 font-semibold">
                      <td className="border px-2 py-1 text-left">Term average · position</td>
                      {s.terms.map((t, i) => (
                        <td key={i} className="border">
                          {t ? `${t.average.toFixed(1)}%${t.position ? ` · ${ordinal(t.position)}/${t.classSize}` : ""}` : "—"}
                        </td>
                      ))}
                      <td className="border">
                        {s.cumulativeAverage != null
                          ? `${s.cumulativeAverage.toFixed(1)}%${s.annualPosition ? ` · ${ordinal(s.annualPosition)}` : ""}`
                          : "—"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <footer className="grid grid-cols-2 gap-10 px-4 pb-6 pt-10 text-xs text-muted-foreground sm:px-6">
            <p className="border-t pt-1">Principal&apos;s signature &amp; stamp</p>
            <p className="border-t pt-1">Date issued</p>
          </footer>
        </article>
      )}
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  )
}
