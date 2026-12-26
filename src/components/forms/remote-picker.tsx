"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { fieldBase } from "@/components/ui/field-styles"
import { FORM_CLEARED } from "@/components/forms/action-form"

type Found = { id: string; name: string; detail: string }

type Props = { endpoint: string; name: string; id: string; placeholder: string; again: string }

/** Find a record by typing (students, books…); the chosen id goes in a hidden field. The endpoint answers `{ items }`. */
export function RemotePicker({ endpoint, name, id, placeholder, again }: Props) {
  const [q, setQ] = useState("")
  const [found, setFound] = useState<Found[]>([])
  const [chosen, setChosen] = useState<Found | null>(null)
  const [loading, setLoading] = useState(false)
  const [cursor, setCursor] = useState(0)
  const anchor = useRef<HTMLSpanElement>(null)

  // Clear the choice when the form around it is cleared after a save (not when React resets it after an error).
  useEffect(() => {
    const form = anchor.current?.closest("form")
    if (!form) return
    const clear = () => {
      setChosen(null)
      setQ("")
    }
    form.addEventListener(FORM_CLEARED, clear)
    return () => form.removeEventListener(FORM_CLEARED, clear)
  }, [])

  useEffect(() => {
    if (chosen || q.trim().length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(`${endpoint}?q=${encodeURIComponent(q.trim())}`, { signal: controller.signal })
        if (res.ok) setFound((await res.json()).items)
      } catch {
        // Superseded by the next keystroke, or offline.
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, chosen, endpoint])

  const list = q.trim().length >= 2 && !chosen ? found : []
  const pick = (s: Found) => {
    setChosen(s)
    setFound([])
  }

  if (chosen)
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border bg-navy-50/50 px-3 py-2">
        <span ref={anchor} hidden />
        <input type="hidden" name={name} value={chosen.id} />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-navy">{chosen.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{chosen.detail}</span>
        </span>
        <button
          type="button"
          onClick={() => (setChosen(null), setQ(""))}
          className="rounded p-1 text-muted-foreground hover:bg-muted"
          aria-label={again}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )

  return (
    <div className="relative">
      <span ref={anchor} hidden />
      <input
        id={id}
        value={q}
        onChange={(e) => (setQ(e.target.value), setCursor(0))}
        onKeyDown={(e) => {
          if (!list.length) return
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            setCursor((c) => (c + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length)
          } else if (e.key === "Enter") {
            e.preventDefault()
            pick(list[Math.min(cursor, list.length - 1)])
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        className={cn(fieldBase, "h-10")}
        role="combobox"
        aria-expanded={list.length > 0}
        aria-controls={`${id}-list`}
      />
      {loading ? <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" /> : null}
      {list.length ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-card p-1 shadow-lg"
        >
          {list.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === cursor}>
              <button
                type="button"
                onMouseMove={() => setCursor(i)}
                onClick={() => pick(s)}
                className={cn("w-full rounded px-3 py-2 text-left text-sm", i === cursor ? "bg-navy text-white" : "hover:bg-muted")}
              >
                <span className="block font-medium">{s.name}</span>
                <span className={cn("block text-xs", i === cursor ? "text-white/70" : "text-muted-foreground")}>{s.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** Find an active student by name or admission number. */
export function StudentPicker({ name = "studentId", id = "student" }: { name?: string; id?: string }) {
  return (
    <RemotePicker
      endpoint="/api/students/lookup"
      name={name}
      id={id}
      placeholder="Type a name or admission number"
      again="Choose another student"
    />
  )
}
