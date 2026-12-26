import Image from "next/image"
import { gradeBands } from "@/lib/grading"
import { TERM_LABELS } from "@/lib/terms"
import { formatDate, fullName, ordinal } from "@/lib/utils"
import type { ReportCardData } from "@/lib/report-card"

const PROMOTION: Record<string, string> = {
  PROMOTED: "Promoted to the next class",
  PROMOTED_ON_TRIAL: "Promoted on trial",
  REPEAT: "To repeat the class",
  GRADUATING: "Graduating",
}

const TRAITS = ["Punctuality", "Neatness", "Honesty", "Politeness", "Attentiveness", "Leadership", "Sports", "Handwriting"]
const RATING = ["", "Poor", "Fair", "Good", "Very good", "Excellent"]

/** The termly report card, laid out for A4 and printed straight from the browser. */
export function ReportCard({ data }: { data: ReportCardData }) {
  const { report, subjects, cumulative } = data
  const { student, term } = report
  const level = student.classArm?.level ?? "JSS1"
  const traits = (report.traits ?? {}) as Record<string, number>

  return (
    <article className="mx-auto max-w-4xl bg-white text-[13px] text-navy-900 shadow-sm print:shadow-none">
      <header className="flex items-center gap-3 border-b-4 border-maroon bg-navy px-4 py-4 text-white sm:gap-4 sm:px-6 print:bg-navy">
        <Image loading="eager" src="/brand/shield.png" alt="" width={58} height={68} className="h-12 w-auto sm:h-[68px]" />
        <div className="min-w-0 flex-1 text-center">
          <p className="font-heading text-lg font-bold uppercase leading-tight tracking-wide sm:text-2xl">Government College Ibadan</p>
          <p className="hidden text-xs text-white/80 sm:block">
            Abeokuta Express Road, Apata, Ibadan, Oyo State · governmentcollegeibadan@gmail.com
          </p>
          <p className="mt-1 font-display text-[11px] font-bold uppercase tracking-[0.3em] text-gold">Learning to Serve</p>
        </div>
        <Image loading="eager" src="/brand/shield.png" alt="" width={58} height={68} className="hidden sm:block" />
      </header>
      <div className="bg-gold px-3 py-1.5 text-center font-heading text-xs font-bold uppercase tracking-[0.12em] text-navy-900 sm:text-sm sm:tracking-[0.2em]">
        Student&apos;s Report · {TERM_LABELS[term.name]} · {term.session.name} Session
      </div>

      <section className="grid grid-cols-2 gap-x-4 gap-y-2 border-b px-4 py-4 sm:grid-cols-4 sm:gap-x-6 sm:px-6">
        <Info label="Name" value={fullName(student)} wide />
        <Info label="Admission no." value={student.admissionNo} />
        <Info label="Class" value={report.classArmName} />
        <Info label="House" value={student.house?.name ?? "—"} />
        <Info label="Position" value={report.position ? `${ordinal(report.position)} of ${report.classSize}` : "—"} />
        <Info label="Average" value={`${report.average.toFixed(2)}%`} />
        <Info label="Total score" value={`${report.totalScore} / ${report.subjectsTaken * 100}`} />
        <Info
          label="Attendance"
          value={report.timesPresent != null ? `${report.timesPresent}${term.daysOpened ? ` of ${term.daysOpened}` : ""} days` : "—"}
        />
        <Info label="Next term begins" value={formatDate(term.nextTermBegins)} />
        <Info
          label="Conduct"
          value={`${data.conduct.merits} merit${data.conduct.merits === 1 ? "" : "s"}, ${data.conduct.incidents} incident${data.conduct.incidents === 1 ? "" : "s"}`}
        />
        {cumulative && report.cumulativeAverage != null ? (
          <>
            <Info label="Cumulative average" value={`${report.cumulativeAverage.toFixed(2)}%`} />
            <Info
              label="Annual position"
              value={report.annualPosition ? `${ordinal(report.annualPosition)} of ${report.classSize}` : "—"}
            />
          </>
        ) : null}
      </section>
      {cumulative && report.promotion ? (
        <p
          className={`border-b px-4 py-2 text-center font-heading text-sm font-bold uppercase tracking-wide sm:px-6 ${
            report.promotion === "REPEAT" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"
          }`}
        >
          Promotion: {PROMOTION[report.promotion]}
        </p>
      ) : null}

      <section className="overflow-x-auto px-4 py-4 sm:px-6">
        <table className={`w-full ${cumulative ? "min-w-[820px]" : "min-w-[640px]"} border-collapse text-center print:min-w-0`}>
          <thead>
            <tr className="bg-navy-50 text-[11px] uppercase text-navy">
              <th className="border px-2 py-1.5 text-left">Subject</th>
              <th className="border px-1">1st CA</th>
              <th className="border px-1">2nd CA</th>
              <th className="border px-1">Exam</th>
              <th className="border px-1">Total</th>
              <th className="border px-1">Grade</th>
              <th className="border px-1">Class avg</th>
              <th className="border px-1">High</th>
              <th className="border px-1">Low</th>
              <th className="border px-1">Pos.</th>
              {cumulative ? (
                <>
                  <th className="border bg-gold-50 px-1">1st term</th>
                  <th className="border bg-gold-50 px-1">2nd term</th>
                  <th className="border bg-gold-50 px-1">Cum. avg</th>
                </>
              ) : null}
              <th className="border px-2 text-left">Remark</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => (
              <tr key={s.id}>
                <td className="border px-2 py-1 text-left font-medium">{s.subject.name}</td>
                <td className="border">{s.ca1 ?? "—"}</td>
                <td className="border">{s.ca2 ?? "—"}</td>
                <td className="border">{s.exam ?? "—"}</td>
                <td className="border font-bold">{s.total}</td>
                <td className={`border font-bold ${s.grade?.startsWith("F") ? "text-red-700" : "text-maroon"}`}>{s.grade}</td>
                <td className="border">{s.classAverage.toFixed(1)}</td>
                <td className="border">{s.highest}</td>
                <td className="border">{s.lowest}</td>
                <td className="border">{s.position ? ordinal(s.position) : "—"}</td>
                {cumulative ? (
                  <>
                    <td className="border bg-gold-50/40">{s.firstTerm ?? "—"}</td>
                    <td className="border bg-gold-50/40">{s.secondTerm ?? "—"}</td>
                    <td className="border bg-gold-50/40 font-bold">{s.cumulative != null ? s.cumulative.toFixed(1) : "—"}</td>
                  </>
                ) : null}
                <td className="border px-2 text-left">{s.remark}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-4 px-4 pb-4 sm:grid-cols-2 sm:px-6">
        <div>
          <p className="mb-1 font-heading text-sm font-bold uppercase text-navy">Character &amp; skills</p>
          <table className="w-full border-collapse">
            <tbody>
              {TRAITS.filter((t) => traits[t]).map((t) => (
                <tr key={t}>
                  <td className="border px-2 py-0.5">{t}</td>
                  <td className="border px-2 py-0.5 text-center font-semibold">{traits[t]}</td>
                  <td className="border px-2 py-0.5 text-muted-foreground">{RATING[traits[t]]}</td>
                </tr>
              ))}
              {TRAITS.every((t) => !traits[t]) ? (
                <tr>
                  <td className="border px-2 py-2 text-muted-foreground">Not rated this term</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div>
          <p className="mb-1 font-heading text-sm font-bold uppercase text-navy">Grade key</p>
          <div className="grid grid-cols-3 gap-1 text-[11px]">
            {gradeBands(level).map((b, i, all) => (
              <span key={b.grade} className="rounded bg-muted px-1.5 py-0.5">
                <strong>{b.grade}</strong> {b.min}–{i === 0 ? 100 : all[i - 1].min - 1} {b.remark}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-3 border-t px-4 py-4 sm:px-6">
        <Comment
          label={`Form teacher's remark${student.classArm?.formTeacher ? ` (${student.classArm.formTeacher.title ?? ""} ${student.classArm.formTeacher.user.name})` : ""}`}
          text={report.formTeacherComment}
        />
        <Comment label="Principal's remark" text={report.principalComment} />
        <div className="grid grid-cols-2 gap-10 pt-6 text-xs text-muted-foreground">
          <p className="border-t pt-1">Form teacher&apos;s signature</p>
          <p className="border-t pt-1">Principal&apos;s signature &amp; stamp</p>
        </div>
      </section>
    </article>
  )
}

function Info({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 sm:col-span-2" : ""}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  )
}

function Comment({ label, text }: { label: string; text: string | null }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
      <p className="min-h-[1.5rem] border-b border-dashed italic">{text ?? ""}</p>
    </div>
  )
}
