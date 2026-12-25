import "server-only"
import * as bcrypt from "bcryptjs"
import { randomInt } from "node:crypto"
import { prisma } from "@/lib/prisma"

/** A temporary password that is easy to read out over the phone: GCI-7K4M-29QX. */
export function tempPassword() {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
  const part = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("")
  return `GCI-${part()}-${part()}`
}

export const hash = (password: string) => bcrypt.hash(password, 10)

/** The next free admission number for this year: GCI/2027/0001. */
export async function nextAdmissionNo() {
  const year = new Date().getFullYear()
  const prefix = `GCI/${year}/`
  const last = await prisma.student.findFirst({ where: { admissionNo: { startsWith: prefix } }, orderBy: { admissionNo: "desc" } })
  const n = (last ? Number(last.admissionNo.slice(prefix.length)) || 0 : 0) + 1
  return `${prefix}${String(n).padStart(4, "0")}`
}
