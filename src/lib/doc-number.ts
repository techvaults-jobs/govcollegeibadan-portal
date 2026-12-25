import "server-only"
import { randomBytes } from "node:crypto"

/** GCI-INV-26-8F3K2Q: short enough to read over the phone, unique enough to never repeat. */
export function docNumber(prefix: string) {
  const year = new Date().getFullYear().toString().slice(2)
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
  const bytes = randomBytes(6)
  const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
  return `GCI-${prefix}-${year}-${code}`
}
