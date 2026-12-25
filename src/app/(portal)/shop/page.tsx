import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { requireCapability, familyStudentIds } from "@/lib/session"
import { paystackConfigured } from "@/lib/paystack"
import { PageHeader, EmptyState } from "@/components/layout/page-header"
import { Shop } from "@/components/store/shop"

export const metadata: Metadata = { title: "School Store" }

export default async function ShopPage() {
  const user = await requireCapability("family.view")
  const ids = (await familyStudentIds(user)) ?? []
  if (ids.length === 0) return <EmptyState title="No student linked" />
  const [students, products] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, include: { classArm: true } }),
    prisma.product.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
  ])
  return (
    <div className="space-y-6">
      <PageHeader
        title="School Store"
        description="Uniforms, sportswear, textbooks and stationery. Order and pay here, then collect at the store."
      />
      <Shop
        online={paystackConfigured()}
        students={students.map((s) => ({ id: s.id, name: s.firstName, level: s.classArm?.level ?? null }))}
        products={products.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          priceKobo: p.priceKobo,
          stock: p.stock,
          sizes: p.sizes,
          levels: p.levels,
          description: p.description,
        }))}
      />
    </div>
  )
}
