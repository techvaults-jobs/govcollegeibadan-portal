import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** ₦125,000 from 12500000 kobo. Kobo show only when there are any. */
export function naira(kobo: number | null | undefined) {
  // `|| 0` turns -0 (a negated empty total) into 0, so it never prints "-₦0".
  const value = (kobo ?? 0) / 100 || 0
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}

/**
 * Kobo from what a person typed in naira ("125,000", "1500.50"). Returns null
 * for anything that is not a non-negative amount, so a form can refuse it
 * instead of saving ₦0.
 */
export function toKobo(input: unknown): number | null {
  const text = String(input ?? "").replace(/[₦,\s]/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  return Math.round(Number(text) * 100)
}

/**
 * Dates are always shown in Lagos time. Without a time zone the server (UTC on
 * Railway) prints times an hour behind the school's clocks, and a page drawn on
 * the server disagrees with the same page in the browser.
 */
export function formatDate(date: Date | string | null | undefined) {
  if (!date) return "—"
  return new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", year: "numeric", month: "short", day: "numeric" }).format(
    new Date(date)
  )
}

export function formatDateTime(date: Date | string | null | undefined) {
  if (!date) return "—"
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date))
}

/** Midnight at the start of today in Lagos, as a UTC instant. Lagos has no DST. */
export function startOfLagosDay(now = new Date()) {
  const lagos = new Date(now.getTime() + 60 * 60 * 1000)
  lagos.setUTCHours(0, 0, 0, 0)
  return new Date(lagos.getTime() - 60 * 60 * 1000)
}

/** Today's date in Lagos as YYYY-MM-DD. */
export function lagosToday(now = new Date()) {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** A YYYY-MM-DD school day as the Date stored in @db.Date columns, or null if it is not a real date. */
export function schoolDay(value: string | undefined | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date
}

export function labelize(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

export function fullName(person: { firstName: string; lastName: string; otherNames?: string | null }) {
  return [person.lastName.toUpperCase(), person.firstName, person.otherNames].filter(Boolean).join(" ")
}

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"]
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/** Owed and past its due date (due on the 15th means overdue from the 16th, Lagos time). */
export function isOverdue(invoice: { status: string; dueDate: Date | null }, now = new Date()) {
  if (!invoice.dueDate || invoice.status === "PAID" || invoice.status === "CANCELLED") return false
  return invoice.dueDate < schoolDay(lagosToday(now))!
}

/** The current moment, for server components that compare against it (kept out of render bodies for lint). */
export function now() {
  return new Date()
}

/** Monday-to-Friday days from one school day to another, both included (dates at midnight UTC). */
export function workingDays(start: Date, end: Date) {
  let days = 0
  for (let t = start.getTime(); t <= end.getTime(); t += 86_400_000) {
    const day = new Date(t).getUTCDay()
    if (day !== 0 && day !== 6) days++
  }
  return days
}

/**
 * Text colour that reads on a given background (WCAG contrast): white on dark
 * colours, the school's ink on light ones, e.g. on Carr House orange.
 */
export function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // Contrast with white is (1.05)/(L+0.05); with ink #001938 (L≈0.0095) it is (L+0.05)/0.0595.
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.0595 ? "#ffffff" : "#001938"
}
