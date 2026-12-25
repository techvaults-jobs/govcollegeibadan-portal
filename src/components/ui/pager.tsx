import Link from "next/link"

export function Pager({
  page,
  count,
  pageSize,
  params,
}: {
  page: number
  count: number
  pageSize: number
  params: Record<string, string | undefined>
}) {
  const pages = Math.ceil(count / pageSize)
  if (pages <= 1) return <p className="border-t px-4 py-3 text-xs text-muted-foreground">{count} shown</p>
  const href = (p: number) =>
    `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), page: String(p) } as Record<string, string>)}`
  return (
    <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground">
        Page {page} of {pages} · {count} in all
      </span>
      <span className="flex gap-3">
        {page > 1 ? (
          <Link href={href(page - 1)} className="text-secondary hover:underline">
            ← Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link href={href(page + 1)} className="text-secondary hover:underline">
            Next →
          </Link>
        ) : null}
      </span>
    </div>
  )
}
