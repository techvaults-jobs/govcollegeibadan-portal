import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { fullName, naira } from "@/lib/utils"

export const dynamic = "force-dynamic"

export type SearchHit = { title: string; subtitle?: string; href: string }
export type SearchGroup = { label: string; items: SearchHit[] }

/**
 * Quick search behind the header box (and Ctrl+K). Each group is searched
 * only when the person's role may open what it finds.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return Response.json({ groups: [] }, { status: 401 })
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60)
  if (q.length < 2) return Response.json({ groups: [] })
  const like = { contains: q, mode: "insensitive" as const }
  const words = q.split(/\s+/).filter(Boolean)

  const [students, invoices, receipts, classes, parents] = await Promise.all([
    can(user.role, "students.view") || can(user.role, "fees.view")
      ? prisma.student.findMany({
          // "ade tobi" finds Tobi Adeyemi: every word must match a name or the admission number.
          where: {
            AND: words.map((w) => ({
              OR: [
                { firstName: { contains: w, mode: "insensitive" as const } },
                { lastName: { contains: w, mode: "insensitive" as const } },
                { otherNames: { contains: w, mode: "insensitive" as const } },
                { admissionNo: { contains: w, mode: "insensitive" as const } },
              ],
            })),
          },
          include: { classArm: true },
          orderBy: [{ status: "asc" }, { lastName: "asc" }],
          take: 8,
        })
      : [],
    can(user.role, "fees.view")
      ? prisma.invoice.findMany({ where: { number: like }, include: { student: true }, orderBy: { createdAt: "desc" }, take: 5 })
      : [],
    can(user.role, "fees.view") ? prisma.payment.findMany({ where: { reference: like }, orderBy: { createdAt: "desc" }, take: 5 }) : [],
    can(user.role, "students.view")
      ? prisma.classArm.findMany({ where: { name: like }, orderBy: [{ level: "asc" }, { arm: "asc" }], take: 5 })
      : [],
    can(user.role, "parents.manage")
      ? prisma.user.findMany({
          where: { role: "PARENT", OR: [{ name: like }, { email: like }, { phone: like }] },
          orderBy: { name: "asc" },
          take: 5,
        })
      : [],
  ])

  const groups: SearchGroup[] = [
    {
      label: "Students",
      items: students.map((s) => ({
        title: fullName(s),
        subtitle: [s.admissionNo, s.classArm?.name, s.status !== "ACTIVE" ? s.status.toLowerCase() : null].filter(Boolean).join(" · "),
        href: `/students/${s.id}`,
      })),
    },
    {
      label: "Classes",
      items: classes.map((c) => ({
        title: c.name,
        subtitle: can(user.role, "classes.manage") ? "Class page" : "Students in this class",
        href: can(user.role, "classes.manage") ? `/classes/${c.id}` : `/students?class=${c.id}`,
      })),
    },
    {
      label: "Invoices",
      items: invoices.map((i) => ({
        title: i.number,
        subtitle: `${fullName(i.student)} · ${naira(i.totalKobo - i.paidKobo)} owed`,
        href: `/fees/invoices/${i.id}`,
      })),
    },
    {
      label: "Receipts",
      items: receipts.map((p) => ({
        title: p.reference,
        subtitle: `${naira(p.amountKobo)} · ${p.status.toLowerCase()}`,
        href: `/receipts/${p.reference}`,
      })),
    },
    {
      label: "Parents",
      items: parents.map((p) => ({
        title: p.name,
        subtitle: [p.phone, p.email].filter(Boolean).join(" · "),
        href: `/parents?q=${encodeURIComponent(p.name)}`,
      })),
    },
  ].filter((g) => g.items.length > 0)

  return Response.json({ groups })
}
