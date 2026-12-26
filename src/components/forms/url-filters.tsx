"use client"

import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { Search, X } from "lucide-react"
import { Select, Input } from "@/components/ui/input"
import { Combobox } from "@/components/ui/combobox"
import { cn } from "@/lib/utils"

/** Longer than this, a filter becomes a dropdown you can type into. */
const SEARCHABLE_FROM = 7

function useSetParam() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, start] = useTransition()
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete("page")
    start(() => router.replace(`${pathname}?${next.toString()}`))
  }
  return { set, pending, value: (key: string) => params.get(key) ?? "" }
}

/** A filter dropdown that lives in the address, so a filtered list can be bookmarked or shared. */
export function UrlSelect({
  name,
  options,
  placeholder,
  className,
}: {
  name: string
  options: { value: string; label: string }[]
  placeholder?: string
  className?: string
}) {
  const { set, pending, value } = useSetParam()
  const width = cn(
    "min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:w-auto sm:min-w-40 sm:flex-none sm:basis-auto",
    pending && "opacity-60",
    className
  )
  if (options.length >= SEARCHABLE_FROM)
    return (
      <Combobox
        aria-label={placeholder ?? name}
        options={options}
        value={value(name)}
        onValueChange={(v) => set(name, v)}
        emptyLabel={placeholder}
        placeholder={placeholder ?? "Type to search…"}
        className={cn(width, "sm:w-56")}
      />
    )
  return (
    <Select aria-label={placeholder ?? name} value={value(name)} onChange={(e) => set(name, e.target.value)} className={width}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  )
}

/** A search box that filters the list as you type (and on Enter), with a clear button. */
export function UrlSearch({ name = "q", placeholder = "Search…", className }: { name?: string; placeholder?: string; className?: string }) {
  const { set, pending, value } = useSetParam()
  const [text, setText] = useState(value(name))
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const apply = (next: string) => {
    clearTimeout(timer.current)
    if (next.trim() !== value(name)) set(name, next.trim())
  }
  return (
    <form
      role="search"
      className={cn("relative w-full sm:w-auto", className)}
      onSubmit={(e) => {
        e.preventDefault()
        apply(text)
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        name={name}
        type="search"
        value={text}
        onChange={(e) => {
          const next = e.target.value
          setText(next)
          clearTimeout(timer.current)
          // Wait for a pause in typing, so each letter is not a new page load.
          timer.current = setTimeout(() => apply(next), 350)
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn("w-full pl-9 pr-9 sm:w-64 [&::-webkit-search-cancel-button]:hidden", pending && "opacity-60")}
      />
      {text ? (
        <button
          type="button"
          onClick={() => {
            setText("")
            apply("")
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </form>
  )
}
