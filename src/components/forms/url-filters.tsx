"use client"

import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { useTransition } from "react"
import { Select, Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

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
  return (
    <Select
      aria-label={placeholder ?? name}
      value={value(name)}
      onChange={(e) => set(name, e.target.value)}
      className={cn(
        "min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:w-auto sm:min-w-40 sm:flex-none sm:basis-auto",
        pending && "opacity-60",
        className
      )}
    >
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  )
}

export function UrlSearch({ name = "q", placeholder = "Search…", className }: { name?: string; placeholder?: string; className?: string }) {
  const { set, pending, value } = useSetParam()
  return (
    <form
      className={cn("w-full sm:w-auto", className)}
      onSubmit={(e) => {
        e.preventDefault()
        set(name, String(new FormData(e.currentTarget).get(name) ?? "").trim())
      }}
    >
      <Input
        name={name}
        type="search"
        defaultValue={value(name)}
        placeholder={placeholder}
        className={cn("w-full sm:w-64", pending && "opacity-60")}
      />
    </form>
  )
}
