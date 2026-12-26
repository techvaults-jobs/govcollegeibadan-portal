import { labelize } from "@/lib/utils"

export const CLASS_LEVELS = ["JSS1", "JSS2", "JSS3", "SSS1", "SSS2", "SSS3"] as const
export const levelLabel = (level: string) => `${level.slice(0, 3)} ${level.slice(3)}`

export const FEE_CATEGORIES = [
  "TUITION",
  "HOSTEL",
  "PTA_LEVY",
  "DEVELOPMENT_LEVY",
  "EXAMINATION",
  "SPORTS",
  "ICT",
  "MEDICAL",
  "UNIFORM",
  "BOOKS",
  "OTHER",
] as const
export const feeCategoryOptions = FEE_CATEGORIES.map((c) => ({
  value: c,
  label: c === "ICT" ? "ICT" : c === "PTA_LEVY" ? "PTA Levy" : labelize(c),
}))

export const PRODUCT_CATEGORIES = ["UNIFORM", "BOOK", "STATIONERY", "SPORTSWEAR", "HOSTEL_ITEM", "OTHER"] as const
export const productCategoryOptions = PRODUCT_CATEGORIES.map((c) => ({ value: c, label: labelize(c) }))

export const PURPOSE_LABELS = { INVOICE: "School fees", STORE_ORDER: "Store order", WALLET_TOPUP: "Buttery top-up" } as const

export const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI"] as const
export const WEEKDAY_LABELS: Record<(typeof WEEKDAYS)[number], string> = {
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THU: "Thursday",
  FRI: "Friday",
}

export const OUTCOME_LABELS = {
  RETURNED_TO_CLASS: "Back to class",
  RESTING_IN_SICK_BAY: "Resting in sick bay",
  REFERRED_TO_HOSPITAL: "Referred to hospital",
  SENT_HOME: "Sent home",
} as const

export const EXEAT_LABELS = {
  REQUESTED: "Waiting for approval",
  APPROVED: "Approved",
  DECLINED: "Declined",
  OUT: "Out of school",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
} as const
export const EXEAT_TONE = {
  REQUESTED: "warning",
  APPROVED: "default",
  DECLINED: "danger",
  OUT: "gold",
  RETURNED: "success",
  CANCELLED: "muted",
} as const

export const VISIT_PURPOSES = ["Parent visit", "Official", "Delivery", "Interview", "Contractor", "Other"] as const

export const LEAVE_LABELS = {
  ANNUAL: "Annual leave",
  SICK: "Sick leave",
  CASUAL: "Casual leave",
  MATERNITY: "Maternity leave",
  PATERNITY: "Paternity leave",
  STUDY: "Study leave",
  OTHER: "Other",
} as const

export const MERIT_CATEGORIES = [
  "Academic excellence",
  "Effort and improvement",
  "Leadership",
  "Sports",
  "Arts and culture",
  "Kindness and service",
  "Neatness",
  "Punctuality",
] as const
export const INCIDENT_CATEGORIES = [
  "Lateness",
  "Uniform",
  "Homework not done",
  "Noise or disruption",
  "Disrespect",
  "Out of bounds",
  "Damage to property",
  "Fighting",
  "Bullying",
  "Exam malpractice",
  "Other",
] as const
export const SANCTIONS = ["Verbal warning", "Written warning", "Detention", "Manual labour", "Parents invited", "Suspension"] as const

export const APPLICATION_LABELS = {
  SUBMITTED: "Received",
  SHORTLISTED: "Invited to the entrance exam",
  EXAM_TAKEN: "Exam taken",
  ADMITTED: "Offered admission",
  WAITLISTED: "On the waiting list",
  NOT_ADMITTED: "Not offered admission",
  ENROLLED: "Enrolled",
  WITHDRAWN: "Withdrawn",
} as const
export const APPLICATION_TONE = {
  SUBMITTED: "muted",
  SHORTLISTED: "default",
  EXAM_TAKEN: "gold",
  ADMITTED: "success",
  WAITLISTED: "warning",
  NOT_ADMITTED: "danger",
  ENROLLED: "success",
  WITHDRAWN: "muted",
} as const

export const EXPENSE_CATEGORIES = [
  "Feeding",
  "Salaries and allowances",
  "Utilities (power, water, diesel)",
  "Repairs and maintenance",
  "Hostel supplies",
  "Medical supplies",
  "Teaching materials",
  "Library books",
  "Store stock",
  "Transport",
  "Events and sports",
  "Cleaning and sanitation",
  "Security",
  "Other",
] as const
export const PAYMENT_METHODS = ["Bank transfer", "Cash", "Cheque", "POS"] as const
/** Spending the bursar records below this (in kobo) is petty cash and approves itself. */
export const PETTY_CASH_KOBO = 50_000_00
