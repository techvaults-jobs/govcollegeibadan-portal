"use client"

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronsUpDown, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { fieldBase } from "@/components/ui/field-styles"
import { FORM_CLEARED } from "@/components/forms/action-form"

export type ComboOption = { value: string; label: string; hint?: string; group?: string }

type Props = {
  options: ComboOption[]
  /** Form field name; the chosen value is submitted under it. */
  name?: string
  id?: string
  defaultValue?: string
  /** Controlled use (filters): the value and what to do when it changes. */
  value?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  /** A first choice meaning "none" (e.g. "All classes", "No teacher"). */
  emptyLabel?: string
  required?: boolean
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

/** Letters and digits only, lower case: "JSS 1A" and "jss1a" compare equal. */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

function matches(option: ComboOption, query: string) {
  if (!query.trim()) return true
  const haystack = `${option.label} ${option.hint ?? ""} ${option.group ?? ""}`.toLowerCase()
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return words.every((w) => haystack.includes(w)) || squash(haystack).includes(squash(query))
}

/**
 * A dropdown you can type into: the list narrows as you type, arrows move,
 * Enter picks, Escape closes. Works inside forms (a hidden field carries the
 * value) and as a controlled filter. The list floats above the page so it is
 * never clipped by a scrolling table or card.
 */
export function Combobox({
  options,
  name,
  id,
  defaultValue = "",
  value: controlled,
  onValueChange,
  placeholder = "Type to search…",
  emptyLabel,
  required,
  disabled,
  className,
  "aria-label": ariaLabel,
}: Props) {
  const [internal, setInternal] = useState(defaultValue)
  const value = controlled ?? internal
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [cursor, setCursor] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  const all = useMemo(() => (emptyLabel !== undefined ? [{ value: "", label: emptyLabel }, ...options] : options), [options, emptyLabel])
  const selected = all.find((o) => o.value === value)
  // While typing, only matches are listed, so Enter picks the best match (not "None").
  const shown = useMemo(() => (query.trim() ? options.filter((o) => matches(o, query)) : all).slice(0, 200), [all, options, query])
  const active = Math.min(cursor, Math.max(shown.length - 1, 0))

  // Clear back to the starting value when the form is cleared after a save.
  useEffect(() => {
    const form = input.current?.form
    if (!form || controlled !== undefined) return
    const reset = () => setInternal(defaultValue)
    form.addEventListener(FORM_CLEARED, reset)
    return () => form.removeEventListener(FORM_CLEARED, reset)
  }, [defaultValue, controlled])

  // Keep the floating list under the box while the page scrolls or resizes.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => input.current && setRect(input.current.getBoundingClientRect())
    place()
    window.addEventListener("scroll", place, true)
    window.addEventListener("resize", place)
    return () => {
      window.removeEventListener("scroll", place, true)
      window.removeEventListener("resize", place)
    }
  }, [open])

  // Close on a click anywhere else.
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (!input.current?.parentElement?.contains(t) && !list.current?.contains(t)) close()
    }
    document.addEventListener("pointerdown", away)
    return () => document.removeEventListener("pointerdown", away)
  })

  function close() {
    setOpen(false)
    setQuery("")
  }
  function choose(option: ComboOption | undefined) {
    if (!option) return
    if (controlled === undefined) setInternal(option.value)
    onValueChange?.(option.value)
    close()
    input.current?.blur()
  }
  function openList() {
    if (disabled) return
    setOpen(true)
    setCursor(
      Math.max(
        0,
        all.findIndex((o) => o.value === value)
      )
    )
  }

  const below = rect ? window.innerHeight - rect.bottom > 260 || rect.top < 260 : true
  let lastGroup: string | undefined

  return (
    <div className={cn("relative min-w-0", className)}>
      {name ? (
        // A text field (not hidden) so the browser's "please choose" check works for required fields.
        <input
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0"
          name={name}
          value={value}
          required={required}
          onChange={() => {}}
          onFocus={() => input.current?.focus()}
        />
      ) : null}
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        value={open ? query : (selected?.label ?? "")}
        placeholder={open ? (selected?.label ?? placeholder) : placeholder}
        onFocus={openList}
        onClick={openList}
        onChange={(e) => {
          setQuery(e.target.value)
          setCursor(0)
          if (!open) setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            if (!open) return openList()
            const next = (active + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(shown.length, 1)
            setCursor(next)
            list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" })
          } else if (e.key === "Enter") {
            if (open) {
              e.preventDefault()
              choose(shown[active])
            }
          } else if (e.key === "Escape") {
            if (open) {
              e.preventDefault()
              close()
            }
          } else if (e.key === "Tab") {
            close()
          }
        }}
        className={cn(fieldBase, "h-10 pr-14", !open && !selected?.value && "text-muted-foreground")}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-1 text-muted-foreground">
        {value && emptyLabel !== undefined && !disabled ? (
          <button
            type="button"
            className="pointer-events-auto rounded p-0.5 hover:bg-muted hover:text-foreground"
            aria-label="Clear"
            onClick={() => choose(all[0])}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
        <ChevronsUpDown className="h-4 w-4" />
      </span>
      {open && rect
        ? createPortal(
            <ul
              ref={list}
              id={listId}
              role="listbox"
              data-combobox-list
              style={{
                // Clickable even under an open dialog, which turns pointer events off outside itself.
                pointerEvents: "auto",
                position: "fixed",
                left: rect.left,
                width: Math.max(rect.width, 220),
                ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }),
              }}
              className="z-[60] max-h-72 overflow-y-auto overscroll-contain rounded-md border bg-card p-1 text-sm shadow-lg"
            >
              {shown.length === 0 ? <li className="px-3 py-2 text-muted-foreground">Nothing matches “{query}”.</li> : null}
              {shown.map((o, i) => {
                const heading = o.group && o.group !== lastGroup ? o.group : null
                lastGroup = o.group
                return (
                  <li key={`${o.value}:${i}`} role="presentation">
                    {heading ? (
                      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        {heading}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={o.value === value}
                      onMouseMove={() => setCursor(i)}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => choose(o)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded px-3 py-2 text-left",
                        i === active ? "bg-navy text-white" : "hover:bg-muted",
                        o.value === "" && i !== active && "text-muted-foreground"
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{o.label}</span>
                        {o.hint ? (
                          <span className={cn("block truncate text-xs", i === active ? "text-white/70" : "text-muted-foreground")}>
                            {o.hint}
                          </span>
                        ) : null}
                      </span>
                      {o.value === value ? <Check className="h-4 w-4 shrink-0" /> : null}
                    </button>
                  </li>
                )
              })}
            </ul>,
            document.body
          )
        : null}
    </div>
  )
}
