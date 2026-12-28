import type { UserRole } from "@prisma/client"

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "System Administrator",
  PRINCIPAL: "Principal",
  BURSAR: "Bursar",
  TEACHER: "Teacher",
  HOUSE_MASTER: "House Master",
  STORE_KEEPER: "Store Keeper",
  BUTTERY_OPERATOR: "Buttery Operator",
  NURSE: "School Nurse",
  SECURITY: "Gate Security",
  LIBRARIAN: "Librarian",
  PARENT: "Parent / Guardian",
  STUDENT: "Student",
}

/**
 * Every capability in the portal and the roles that hold it. Pages and server
 * actions both check these, so hiding a menu item is never the only lock.
 */
const CAPABILITIES = {
  "students.view": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER", "NURSE"],
  "students.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "staff.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "parents.manage": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"],
  "classes.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "sessions.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "scores.enter": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"],
  /** Enter scores for any subject, not only the ones assigned to you. */
  "scores.any": ["SUPER_ADMIN", "PRINCIPAL"],
  "results.compile": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"],
  "attendance.mark": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"],
  /** Set homework. Teachers only for the subjects they teach; the principal for any. */
  "homework.set": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"],
  /** Write weekly lesson notes. Teachers only for the subjects they teach. */
  "lessons.write": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"],
  /** Approve or return lesson notes; see who has not submitted. */
  "lessons.review": ["SUPER_ADMIN", "PRINCIPAL"],
  "conduct.record": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "HOUSE_MASTER"],
  "students.import": ["SUPER_ADMIN", "PRINCIPAL"],
  "admissions.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "timetable.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "timetable.view": ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "HOUSE_MASTER"],
  "results.publish": ["SUPER_ADMIN", "PRINCIPAL"],
  "fees.view": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"],
  "fees.manage": ["SUPER_ADMIN", "BURSAR"],
  "payments.record": ["SUPER_ADMIN", "BURSAR"],
  /** Ask for money to be spent (department heads). */
  "expenses.request": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "HOUSE_MASTER", "NURSE", "STORE_KEEPER", "LIBRARIAN"],
  "expenses.approve": ["SUPER_ADMIN", "PRINCIPAL"],
  /** Record that approved spending was paid out; see every expense. */
  "expenses.pay": ["SUPER_ADMIN", "BURSAR"],
  /** Undo a payment recorded by mistake. Refunds themselves happen outside the portal. */
  "payments.reverse": ["SUPER_ADMIN", "BURSAR"],
  "hostel.view": ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "BURSAR"],
  "hostel.manage": ["SUPER_ADMIN", "HOUSE_MASTER"],
  /** Approve exeats and check boarders out and in. */
  "exeat.manage": ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER"],
  /** Check approved exeats out and back in at the gate (not approve them). */
  "exeat.gate": ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "SECURITY"],
  "visitors.manage": ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "SECURITY"],
  "library.manage": ["SUPER_ADMIN", "PRINCIPAL", "LIBRARIAN"],
  "store.manage": ["SUPER_ADMIN", "STORE_KEEPER"],
  "store.view": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "STORE_KEEPER"],
  "buttery.sell": ["SUPER_ADMIN", "BUTTERY_OPERATOR"],
  "buttery.manage": ["SUPER_ADMIN", "BURSAR"],
  "announcements.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  "calendar.manage": ["SUPER_ADMIN", "PRINCIPAL"],
  /** Message families. Teachers may message only the families of their form classes. */
  "messages.send": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER"],
  "audit.view": ["SUPER_ADMIN", "PRINCIPAL"],
  "overview.view": ["SUPER_ADMIN", "PRINCIPAL"],
  "leave.approve": ["SUPER_ADMIN", "PRINCIPAL"],
  "settings.manage": ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"],
  "family.view": ["PARENT", "STUDENT"],
  /** Record sick bay visits. House masters may record at night when the nurse is off duty. */
  "health.record": ["SUPER_ADMIN", "NURSE", "HOUSE_MASTER"],
  /** See health records: allergies, conditions and sick bay visits. */
  "health.view": ["SUPER_ADMIN", "PRINCIPAL", "NURSE", "HOUSE_MASTER"],
} as const satisfies Record<string, readonly UserRole[]>

export type Capability = keyof typeof CAPABILITIES

export function can(role: UserRole, capability: Capability) {
  return (CAPABILITIES[capability] as readonly UserRole[]).includes(role)
}

export const isStaffRole = (role: UserRole) => role !== "PARENT" && role !== "STUDENT"
