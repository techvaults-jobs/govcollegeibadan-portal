import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"
import { can } from "@/lib/roles"
import { availability } from "@/lib/library"

export const dynamic = "force-dynamic"

/** Books by title, author or ISBN, for the issue form's picker. */
export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user || !can(user.role, "library.manage")) return Response.json({ items: [] }, { status: 403 })
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60)
  if (q.length < 2) return Response.json({ items: [] })
  const like = { contains: q, mode: "insensitive" as const }
  const books = await prisma.book.findMany({
    where: { isActive: true, OR: [{ title: like }, { author: like }, { isbn: like }] },
    orderBy: { title: "asc" },
    take: 8,
  })
  const out = await availability(books.map((b) => b.id))
  return Response.json({
    items: books.map((b) => ({
      id: b.id,
      name: b.title,
      detail: [b.author, b.shelf ? `Shelf ${b.shelf}` : null, `${b.copies - (out.get(b.id) ?? 0)} of ${b.copies} on the shelf`]
        .filter(Boolean)
        .join(" · "),
    })),
  })
}
