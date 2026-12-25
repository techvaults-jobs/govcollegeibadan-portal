import type { UserRole } from "@prisma/client"
import {
  BadgeCheck,
  BedDouble,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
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
        roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER", "STORE_KEEPER", "BUTTERY_OPERATOR", "PARENT", "STUDENT"],
      },
      {
        href: "/announcements",
        label: "Announcements",
        icon: Megaphone,
        roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER", "STORE_KEEPER", "BUTTERY_OPERATOR", "PARENT", "STUDENT"],
      },
    ],
  },
  {
    title: "My Family",
    items: [
      { href: "/my/fees", label: "Fees & Payments", icon: Receipt, roles: FAMILY },
      { href: "/my/results", label: "Results", icon: FileSpreadsheet, roles: FAMILY },
      { href: "/my/hostel", label: "Hostel Checklist", icon: ClipboardCheck, roles: FAMILY },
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
        roles: ["SUPER_ADMIN", "PRINCIPAL", "BURSAR", "TEACHER", "HOUSE_MASTER"],
      },
      { href: "/classes", label: "Classes", icon: School, roles: ADMIN },
      { href: "/subjects", label: "Subjects", icon: BookOpen, roles: ADMIN },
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
    ],
  },
  {
    title: "Boarding",
    items: [
      { href: "/hostel", label: "Houses & Beds", icon: BedDouble, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER", "BURSAR"] },
      { href: "/hostel/clearance", label: "Resumption Check", icon: ClipboardCheck, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER"] },
      { href: "/hostel/checklist", label: "Boarder's List", icon: ClipboardList, roles: ["SUPER_ADMIN", "PRINCIPAL", "HOUSE_MASTER"] },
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

export function navFor(role: UserRole): NavSection[] {
  return NAV.map((section) => ({ ...section, items: section.items.filter((item) => item.roles.includes(role)) })).filter(
    (section) => section.items.length > 0
  )
}
