import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"
import { can, type Capability } from "@/lib/roles"
import { writeAudit } from "@/lib/audit"
import { csvResponse, toCsv } from "@/lib/csv"
import { fullName, isOverdue, lagosToday } from "@/lib/utils"
import { termLabel } from "@/lib/terms"
import { PURPOSE_LABELS } from "@/lib/options"

export const dynamic = "force-dynamic"

const naira = (kobo: number | null | undefined) => ((kobo ?? 0) / 100).toFixed(2)
const when = (d: Date | null | undefined) => (d ? new Date(d.getTime() + 3600_000).toISOString().replace("T", " ").slice(0, 16) : "")

const KINDS: Record<string, Capability> = {
  payments: "fees.view",
  invoices: "fees.view",
  debtors: "fees.view",
  students: "students.view",
  broadsheet: "results.compile",
  alumni: "students.manage",
}

/**
 * Spreadsheet downloads for the bursary and the principal. Same permission as
 * the page the list comes from, and every download is in the audit trail.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params
  const user = await getCurrentUser()
  if (!user) return new Response("Sign in first", { status: 401 })
  const capability = KINDS[kind]
  if (!capability) return new Response("Unknown export", { status: 404 })
  if (!can(user.role, capability)) {
    await writeAudit({ userId: user.id, action: "DENIED", entityType: "Export", entityId: kind, success: false })
    return new Response("Not allowed", { status: 403 })
  }
  const url = new URL(request.url)
  const termId = url.searchParams.get("term")
  const term = termId
    ? await prisma.term.findUnique({ where: { id: termId }, include: { session: true } })
    : await prisma.term.findFirst({ where: { isCurrent: true }, include: { session: true } })
  const stamp = lagosToday()
  let body: string

  if (kind === "payments") {
    const where: Prisma.PaymentWhereInput = { status: "SUCCESS" }
    const from = url.searchParams.get("from")
    const to = url.searchParams.get("to")
    if (from || to)
      where.paidAt = { gte: from ? new Date(`${from}T00:00:00+01:00`) : undefined, lte: to ? new Date(`${to}T23:59:59+01:00`) : undefined }
    const rows = await prisma.payment.findMany({
      where,
      include: {
        invoice: { include: { student: { include: { classArm: true } } } },
        order: { include: { student: { include: { classArm: true } } } },
        wallet: { include: { student: { include: { classArm: true } } } },
      },
      orderBy: { paidAt: "asc" },
    })
    body = toCsv(
      [
        "Date (Lagos)",
        "Receipt",
        "Admission no.",
        "Student",
        "Class",
        "For",
        "Channel",
        "Amount (NGN)",
        "Paystack fee (NGN)",
        "Payer",
        "Note",
      ],
      rows.map((p) => {
        const s = p.invoice?.student ?? p.order?.student ?? p.wallet?.student
        return [
          when(p.paidAt),
          p.reference,
          s?.admissionNo,
          s ? fullName(s) : "",
          s?.classArm?.name,
          PURPOSE_LABELS[p.purpose],
          p.channel,
          naira(p.amountKobo),
          p.feesKobo ? naira(p.feesKobo) : "",
          p.payerName,
          p.note,
        ]
      })
    )
  } else if (kind === "invoices" || kind === "debtors") {
    if (!term) return new Response("No term", { status: 404 })
    const rows = await prisma.invoice.findMany({
      where: { termId: term.id, status: kind === "debtors" ? { in: ["UNPAID", "PART_PAID"] } : { not: "CANCELLED" } },
      include: { student: { include: { classArm: true, guardians: { include: { parent: { include: { user: true } } } } } } },
      orderBy: [{ student: { classArm: { name: "asc" } } }, { student: { lastName: "asc" } }],
    })
    body = toCsv(
      [
        "Invoice",
        "Admission no.",
        "Student",
        "Class",
        "Boarder",
        "Total (NGN)",
        "Paid (NGN)",
        "Balance (NGN)",
        "Status",
        "Due",
        "Payment plan",
        "Parent",
        "Parent phone",
        "Parent email",
      ],
      rows.map((i) => {
        const g = i.student.guardians[0]?.parent.user
        return [
          i.number,
          i.student.admissionNo,
          fullName(i.student),
          i.student.classArm?.name,
          i.student.isBoarder ? "Yes" : "No",
          naira(i.totalKobo),
          naira(i.paidKobo),
          naira(i.totalKobo - i.paidKobo),
          isOverdue(i) ? "OVERDUE" : i.status,
          i.dueDate ? i.dueDate.toISOString().slice(0, 10) : "",
          i.dueNote ?? "",
          g?.name,
          g?.phone,
          g?.email,
        ]
      })
    )
  } else if (kind === "alumni") {
    const year = Number(url.searchParams.get("year")) || null
    const rows = await prisma.student.findMany({
      where: {
        status: "GRADUATED",
        ...(year ? { leftOn: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } } : {}),
      },
      include: { house: true, guardians: { where: { isPrimary: true }, include: { parent: { include: { user: true } } } } },
      orderBy: [{ leftOn: "desc" }, { lastName: "asc" }],
    })
    body = toCsv(
      ["Admission no.", "Surname", "First name", "Set", "Left from", "Date left", "House", "Parent", "Parent phone", "Parent email"],
      rows.map((a) => {
        const g = a.guardians[0]?.parent.user
        return [
          a.admissionNo,
          a.lastName,
          a.firstName,
          a.leftOn?.getUTCFullYear(),
          a.leftClass,
          a.leftOn?.toISOString().slice(0, 10),
          a.house?.name,
          g?.name,
          g?.phone,
          g?.email,
        ]
      })
    )
  } else if (kind === "broadsheet") {
    // Students down, subjects across, for one class and term. Form teachers: their own classes only.
    const arm = await prisma.classArm.findUnique({ where: { id: url.searchParams.get("class") ?? "" } })
    if (!term || !arm) return new Response("Choose a class and term", { status: 404 })
    if (!can(user.role, "results.publish") && arm.formTeacherId !== user.staffId) {
      await writeAudit({ userId: user.id, action: "DENIED", entityType: "Export", entityId: `broadsheet:${arm.name}`, success: false })
      return new Response("Not allowed", { status: 403 })
    }
    const [reports, scores] = await Promise.all([
      prisma.termReport.findMany({
        where: { termId: term.id, classArmName: arm.name },
        include: { student: true },
        orderBy: { position: "asc" },
      }),
      prisma.score.findMany({
        where: { termId: term.id, student: { classArmId: arm.id }, total: { not: null } },
        include: { subject: true },
      }),
    ])
    const subjects = [...new Map(scores.map((s) => [s.subjectId, s.subject])).values()].sort((a, b) => a.name.localeCompare(b.name))
    const mark = new Map(scores.map((s) => [`${s.studentId}:${s.subjectId}`, s.total]))
    const annual = term.name === "THIRD"
    body = toCsv(
      [
        "Position",
        "Admission no.",
        "Student",
        ...subjects.map((s) => s.name),
        "Total",
        "Average",
        ...(annual ? ["Cumulative average", "Annual position", "Promotion"] : []),
      ],
      reports.map((r) => [
        r.position,
        r.student.admissionNo,
        fullName(r.student),
        ...subjects.map((s) => mark.get(`${r.studentId}:${s.id}`) ?? ""),
        r.totalScore,
        r.average.toFixed(2),
        ...(annual ? [r.cumulativeAverage?.toFixed(2) ?? "", r.annualPosition ?? "", r.promotion ?? ""] : []),
      ])
    )
  } else {
    const rows = await prisma.student.findMany({
      where: { status: "ACTIVE" },
      include: { classArm: true, house: true, guardians: { include: { parent: { include: { user: true } } } } },
      orderBy: [{ classArm: { name: "asc" } }, { lastName: "asc" }],
    })
    body = toCsv(
      [
        "Admission no.",
        "Surname",
        "First name",
        "Other names",
        "Class",
        "House",
        "Boarder",
        "Gender",
        "Date of birth",
        "Parent",
        "Parent phone",
        "Parent email",
      ],
      rows.map((s) => {
        const g = s.guardians[0]?.parent.user
        return [
          s.admissionNo,
          s.lastName,
          s.firstName,
          s.otherNames,
          s.classArm?.name,
          s.house?.name,
          s.isBoarder ? "Yes" : "No",
          s.gender,
          s.dateOfBirth?.toISOString().slice(0, 10),
          g?.name,
          g?.phone,
          g?.email,
        ]
      })
    )
  }

  await writeAudit({ userId: user.id, action: "EXPORT", entityType: "Export", entityId: kind, detail: term ? termLabel(term) : undefined })
  return csvResponse(`gci-${kind}-${stamp}.csv`, body)
}
