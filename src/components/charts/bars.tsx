import { cn } from "@/lib/utils"

/**
 * Small, dependency-free charts for the overview pages, drawn as HTML so they
 * print, scale and read on phones. Colours are the validated chart pair
 * (navy #2a5ea3, gold #c29a48 — dataviz validator: CVD ΔE 39, gold below 3:1
 * on white, so every bar carries a visible value label). One hue for a single
 * series; navy then gold, in that order, for two.
 */
export const CHART = { primary: "#2a5ea3", secondary: "#c29a48" } as const

type Row = { label: string; value: number; display: string; hint?: string }

/** Horizontal bars for one measure across categories (largest first is the caller's choice). */
export function Bars({ rows, max, caption }: { rows: Row[]; max?: number; caption: string }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <figure>
      <figcaption className="sr-only">{caption}</figcaption>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="group relative grid grid-cols-[minmax(4.5rem,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span className="truncate text-muted-foreground">{r.label}</span>
            <span className="h-3 rounded-sm bg-muted/70">
              <span
                className="block h-3 rounded-r-[4px] transition-opacity group-hover:opacity-80"
                style={{ width: `${Math.max(0, Math.min(1, r.value / top)) * 100}%`, backgroundColor: CHART.primary }}
              />
            </span>
            <span className="min-w-[4.5rem] text-right font-medium tabular-nums text-foreground">{r.display}</span>
            {r.hint ? <Tip>{`${r.label}: ${r.hint}`}</Tip> : null}
          </li>
        ))}
      </ul>
    </figure>
  )
}

/** Two parts of one whole per category (e.g. boarders and day students), with a legend. */
export function SplitBars({
  rows,
  names,
  caption,
}: {
  rows: { label: string; a: number; b: number }[]
  names: [string, string]
  caption: string
}) {
  const top = Math.max(1, ...rows.map((r) => r.a + r.b))
  return (
    <figure>
      <figcaption className="sr-only">{caption}</figcaption>
      <Legend
        items={[
          { name: names[0], color: CHART.primary },
          { name: names[1], color: CHART.secondary },
        ]}
      />
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="group relative grid grid-cols-[minmax(4.5rem,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span className="truncate text-muted-foreground">{r.label}</span>
            <span className="flex h-3 gap-[2px]">
              {r.a ? (
                <span className="h-3 rounded-l-sm" style={{ width: `${(r.a / top) * 100}%`, backgroundColor: CHART.primary }} />
              ) : null}
              {r.b ? (
                <span className="h-3 rounded-r-[4px]" style={{ width: `${(r.b / top) * 100}%`, backgroundColor: CHART.secondary }} />
              ) : null}
            </span>
            <span className="min-w-[4.5rem] text-right font-medium tabular-nums">{r.a + r.b}</span>
            <Tip>{`${r.label}: ${r.a} ${names[0].toLowerCase()}, ${r.b} ${names[1].toLowerCase()}`}</Tip>
          </li>
        ))}
      </ul>
    </figure>
  )
}

/** Vertical columns over time; only the highest and the latest are labelled, the rest on hover. */
export function Columns({ points, caption }: { points: { label: string; value: number; display: string }[]; caption: string }) {
  const top = Math.max(1, ...points.map((p) => p.value))
  const peak = points.reduce((best, p, i) => (p.value > points[best].value ? i : best), 0)
  return (
    <figure>
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="flex h-44 items-end gap-2 border-b border-border/70 pt-6">
        {points.map((p, i) => {
          const labelled = i === points.length - 1 || (i === peak && p.value > 0)
          return (
            <div key={p.label} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
              {labelled ? <span className="mb-1 truncate text-center text-[11px] font-medium tabular-nums">{p.display}</span> : null}
              <span
                className="block rounded-t-[4px] transition-opacity group-hover:opacity-80"
                style={{ height: `${(p.value / top) * 100}%`, minHeight: p.value ? 2 : 0, backgroundColor: CHART.primary }}
              />
              <Tip>{`${p.label}: ${p.display}`}</Tip>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {points.map((p) => (
          <span key={p.label} className="min-w-0 flex-1 truncate text-center text-[10px] text-muted-foreground">
            {p.label}
          </span>
        ))}
      </div>
    </figure>
  )
}

function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.name} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: i.color }} />
          {i.name}
        </span>
      ))}
    </div>
  )
}

/** Hover (and keyboard-free touch) detail: shown above the mark on hover. */
function Tip({ children, className }: { children: string; className?: string }) {
  return (
    <span
      role="tooltip"
      className={cn(
        "pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-navy-900 px-2 py-1 text-xs text-white shadow group-hover:block",
        className
      )}
    >
      {children}
    </span>
  )
}
