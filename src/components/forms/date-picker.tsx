"use client"

import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"

/** A date filter kept in the address (?date=YYYY-MM-DD). */
export function DatePicker({ name, value, max }: { name: string; value: string; max?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  return (
    <Input
      type="date"
      aria-label="Date"
      value={value}
      max={max}
      className="min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:w-44 sm:flex-none sm:basis-auto"
      onChange={(e) => {
        const next = new URLSearchParams(params.toString())
        if (e.target.value) next.set(name, e.target.value)
        router.replace(`${pathname}?${next.toString()}`)
      }}
    />
  )
}
