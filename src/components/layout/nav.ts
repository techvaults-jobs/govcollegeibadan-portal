import type { UserRole } from "@prisma/client"
import {
  NotebookText,
  Wallet2,
  UserPlus,
  Award,
  NotebookPen,
  Library,
  Plane,
  BookUser,
  PieChart,
  DoorOpen,
  HeartPulse,
  CalendarDays,
  Send,
  TrendingUp,
  BarChart3,
  CalendarClock,
  BadgeCheck,
  BedDouble,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  CalendarCheck,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  Megaphone,
  Receipt,
  School,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"

export type NavItem = { href: string; label: string; icon: LucideIcon; roles: UserRole[] }
export type NavSection = { title: string; items: NavItem[] }

const ADMIN: UserRole[] = ["SUPER_ADMIN", "PRINCIPAL"]
const FAMILY: UserRole[] = ["PARENT", "STUDENT"]
/** Every role. The type check below stops the build if a role is added to the schema but not here. */
const EVERYONE = [
  "SUPER_ADMIN",
  "PRINCIPAL",
  "BURSAR",
  "TEACHER",
  "HOUSE_MASTER",
  "STORE_KEEPER",
  "BUTTERY_OPERATOR",
  "NURSE",
  "SECURITY",
  "LIBRARIAN",
  "PARENT",
  "STUDENT",
] satisfies UserRole[]
type MissingRole = Exclude<UserRole, (typeof EVERYONE)[number]>
const everyRoleListed: [MissingRole] extends [never] ? true : MissingRole = true
void everyRoleListed

/**
 * The menu for each role. It mirrors the capabilities in lib/roles.ts; the
 * pages and actions check those again on the server, so this only decides what
 * is shown, never what is allowed.
 */
export const NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: EVERYONE,
      },
      { href: "/overview", label: "School Overview", icon: PieChart, roles: ["SUPER_ADMIN", "PRINCIPAL"] },
      {
        href: "/announcements",
        label: "Announcements",
        icon: Megaphone,
        roles: EVERYONE,
      },
      {
        href: "/calendar",
        label: "Calendar",
        icon: CalendarDays,
        roles: EVERYONE,
      },
      { href: "/messages", label: "Messages", icon: Send, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER"] },
      { href: "/leave", label: "Leave", icon: Plane, roles: EVERYONE.filter((r) => r !== "PARENT" && r !== "STUDENT") },
    ],
  },
  {
    title: "My Family",
    items: [
      { href: "/my/fees", label: "Fees & Payments", icon: Receipt, roles: FAMILY },
      { href: "/my/results", label: "Results", icon: FileSpreadsheet, roles: FAMILY },
      { href: "/my/timetable", label: "Timetable", icon: CalendarClock, roles: FAMILY },
      { href: "/my/homework", label: "Homework", icon: NotebookPen, roles: FAMILY },
      { href: "/my/conduct", label: "Conduct", icon: Award, roles: FAMILY },
      { href: "/my/hostel", label: "Hostel Checklist", icon: ClipboardCheck, roles: FAMILY },
      { href: "/my/exeats", label: "Exeats", icon: DoorOpen, roles: FAMILY },
      { href: "/my/library", label: "Library Books", icon: Library, roles: FAMILY },
      { href: "/shop", label: "School Store", icon: ShoppingBag, roles: FAMILY },
      { href: "/my/orders", label: "My Orders", icon: ShoppingCart, roles: FAMILY },
      { href: "/my/wallet", label: "Buttery Card", icon: Wallet, roles: FAMILY },
    ],
  },
  {
    title: "Academics",
    items: [
      {
        href: "/students",
        label: "Students",
        icon: GraduationCap,
        roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER", "NURSE"],
      },
      { href: "/classes", label: "Classes", icon: School, roles: ADMIN },
      { href: "/admissions", label: "Admissions", icon: UserPlus, roles: ADMIN },
      { href: "/alumni", label: "Alumni", icon: GraduationCap, roles: ADMIN },
      { href: "/subjects", label: "Subjects", icon: BookOpen, roles: ADMIN },
      { href: "/library", label: "Library", icon: Library, roles: ["SUPER_ADMIN", "PRINCIPAL", "LIBRARIAN"] },
      { href: "/timetable", label: "Timetable", icon: CalendarClock, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "HOUSE_MASTER"] },
      { href: "/homework", label: "Homework", icon: NotebookPen, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
      { href: "/lesson-notes", label: "Lesson Notes", icon: NotebookText, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
      { href: "/conduct", label: "Conduct", icon: Award, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "HOUSE_MASTER"] },
      { href: "/attendance", label: "Attendance", icon: CalendarCheck, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
      { href: "/attendance/summary", label: "Attendance Summary", icon: BarChart3, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
      { href: "/results/scores", label: "Score Entry", icon: ClipboardList, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
      { href: "/results/reports", label: "Report Cards", icon: BadgeCheck, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
    ],
  },
  {
    title: "Bursary",
    items: [
      { href: "/fees", label: "Fees & Levies", icon: Layers, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
      { href: "/fees/invoices", label: "Invoices", icon: Receipt, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
      { href: "/fees/payments", label: "Payments", icon: CreditCard, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
      { href: "/fees/reports", label: "Collections Report", icon: TrendingUp, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
      {
        href: "/expenses",
        label: "Spending",
        icon: Wallet2,
        roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "HOUSE_MASTER", "NURSE", "STORE_KEEPER", "LIBRARIAN"],
      },
    ],
  },
  {
    title: "Health",
    items: [{ href: "/sick-bay", label: "Sick Bay", icon: HeartPulse, roles: ["SUPER_ADMIN", "PRINCIPAL", "NURSE", "HOUSE_MASTER"] }],
  },
  {
    title: "Boarding",
    items: [
      { href: "/exeats", label: "Exeats", icon: DoorOpen, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "SECURITY"] },
      { href: "/visitors", label: "Visitors' Book", icon: BookUser, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "SECURITY"] },
      { href: "/hostel", label: "Houses & Beds", icon: BedDouble, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "BURSAR"] },
      {
        href: "/hostel/clearance",
        label: "Resumption Check",
        icon: ClipboardCheck,
        roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "BURSAR"],
      },
      { href: "/hostel/checklist", label: "Boarder's List", icon: ClipboardList, roles: ["SUPER_ADMIN", "HOUSE_MASTER"] },
    ],
  },
  {
    title: "Store & Buttery",
    items: [
      { href: "/store/orders", label: "Store Orders", icon: ShoppingCart, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "STORE_KEEPER"] },
      { href: "/store/products", label: "Store Products", icon: Store, roles: ["SUPER_ADMIN", "STORE_KEEPER"] },
      { href: "/buttery", label: "Buttery Till", icon: CreditCard, roles: ["SUPER_ADMIN", "BUTTERY_OPERATOR"] },
      { href: "/buttery/cards", label: "Buttery Cards", icon: Wallet, roles: ["SUPER_ADMIN", "BURSAR", "BUTTERY_OPERATOR"] },
      { href: "/buttery/items", label: "Buttery Items", icon: ShoppingBag, roles: ["SUPER_ADMIN", "BURSAR"] },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/parents", label: "Parents", icon: Users, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
      { href: "/staff", label: "Staff & Logins", icon: UserCog, roles: ADMIN },
      { href: "/sessions", label: "Sessions & Terms", icon: History, roles: ADMIN },
      { href: "/audit", label: "Audit Trail", icon: ShieldCheck, roles: ADMIN },
      { href: "/settings", label: "Settings", icon: Settings, roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR"] },
    ],
  },
]

/** The four tabs at the bottom of a phone screen, by role. Everything else is under Menu. */
const MOBILE_TABS: Record<UserRole, string[]> = {
  SUPER_ADMIN: ["/dashboard", "/students", "/fees/payments", "/settings"],
  PRINCIPAL: ["/dashboard", "/overview", "/students", "/results/reports"],
  BURSAR: ["/dashboard", "/fees/invoices", "/fees/payments", "/fees"],
  TEACHER: ["/dashboard", "/attendance", "/results/scores", "/results/reports"],
  HOUSE_MASTER: ["/dashboard", "/exeats", "/hostel/clearance", "/hostel"],
  STORE_KEEPER: ["/dashboard", "/store/orders", "/store/products", "/announcements"],
  BUTTERY_OPERATOR: ["/dashboard", "/buttery", "/buttery/cards", "/announcements"],
  NURSE: ["/dashboard", "/sick-bay", "/students", "/calendar"],
  SECURITY: ["/dashboard", "/visitors", "/exeats", "/announcements"],
  LIBRARIAN: ["/dashboard", "/library", "/announcements", "/calendar"],
  PARENT: ["/dashboard", "/my/fees", "/my/results", "/my/wallet"],
  STUDENT: ["/dashboard", "/my/homework", "/my/timetable", "/my/results"],
}

const SHORT_LABELS: Record<string, string> = {
  "/dashboard": "Home",
  "/fees/payments": "Payments",
  "/fees/invoices": "Invoices",
  "/fees/reports": "Report",
  "/fees": "Fees",
  "/results/reports": "Reports",
  "/results/scores": "Scores",
  "/hostel/clearance": "Check-in",
  "/hostel": "Houses",
  "/store/orders": "Orders",
  "/store/products": "Products",
  "/buttery": "Till",
  "/buttery/cards": "Cards",
  "/my/fees": "Fees",
  "/my/results": "Results",
  "/my/wallet": "Card",
  "/my/hostel": "Hostel",
  "/my/timetable": "Timetable",
  "/my/homework": "Homework",
  "/announcements": "News",
  "/sick-bay": "Sick bay",
  "/exeats": "Exeats",
  "/visitors": "Visitors",
  "/library": "Library",
  "/overview": "Overview",
  "/calendar": "Calendar",
}

export function mobileTabsFor(role: UserRole): NavItem[] {
  const all = NAV.flatMap((s) => s.items)
  return MOBILE_TABS[role]
    .map((href) => all.find((item) => item.href === href && item.roles.includes(role)))
    .filter((item): item is NavItem => !!item)
    .map((item) => ({ ...item, label: SHORT_LABELS[item.href] ?? item.label }))
}

export function navFor(role: UserRole): NavSection[] {
  return NAV.map((section) => ({ ...section, items: section.items.filter((item) => item.roles.includes(role)) })).filter(
    (section) => section.items.length > 0
  )
}
