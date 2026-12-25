import { listTerms, TERM_LABELS } from "@/lib/terms"
import { UrlSelect } from "@/components/forms/url-filters"

/** Picks the term a page shows (?term=…); the current term when none is picked. */
export async function TermSelect() {
  const terms = await listTerms()
  return (
    <UrlSelect
      name="term"
      placeholder="Current term"
      className="max-sm:basis-full"
      options={terms.map((t) => ({ value: t.id, label: `${TERM_LABELS[t.name]} ${t.session.name}${t.isCurrent ? " (current)" : ""}` }))}
    />
  )
}

export async function resolveTerm(termId: string | undefined) {
  const terms = await listTerms()
  return terms.find((t) => t.id === termId) ?? terms.find((t) => t.isCurrent) ?? terms[0] ?? null
}
