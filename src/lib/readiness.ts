import "server-only"
import { prisma } from "@/lib/prisma"
import { getCurrentTerm, getSettings } from "@/lib/terms"

export type Check = { title: string; status: "pass" | "warn" | "fail"; detail: string }

/**
 * Is this portal ready for the school to rely on? Each check reads the live
 * configuration or data and says what to do when it is not right. Shown to the
 * system administrator under Settings; nothing here changes anything.
 */
export async function goLiveChecks(): Promise<Check[]> {
  const url = process.env.NEXTAUTH_URL ?? ""
  const appUrl = process.env.APP_URL ?? ""
  const secret = process.env.NEXTAUTH_SECRET ?? ""
  const paystack = process.env.PAYSTACK_SECRET_KEY ?? ""
  const term = await getCurrentTerm()
  const [demoUsers, admins, adminsToChange, settings, students, staff] = await Promise.all([
    prisma.user.count({ where: { email: { endsWith: "@gci.demo" } } }),
    prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true } }),
    prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true, mustChangePassword: true } }),
    getSettings(),
    // Demo students sign in with admission numbers, so they are recognised by their demo parent.
    prisma.student.count({
      where: { status: "ACTIVE", NOT: { guardians: { some: { parent: { user: { email: { endsWith: "@gci.demo" } } } } } } },
    }),
    prisma.user.count({
      where: { isActive: true, role: { notIn: ["PARENT", "STUDENT", "SUPER_ADMIN"] }, NOT: { email: { endsWith: "@gci.demo" } } },
    }),
  ])
  const host = (() => {
    try {
      return new URL(url).host
    } catch {
      return ""
    }
  })()

  return [
    {
      title: "Web address",
      status: !url.startsWith("https://") ? "fail" : appUrl && appUrl !== url ? "fail" : host.endsWith(".up.railway.app") ? "warn" : "pass",
      detail: !url.startsWith("https://")
        ? "NEXTAUTH_URL must be the portal's https:// address, or sign-in will fail."
        : appUrl && appUrl !== url
          ? `APP_URL (${appUrl}) and NEXTAUTH_URL (${url}) must be the same address.`
          : host.endsWith(".up.railway.app")
            ? `Running on ${host}. Connect the school's own domain (e.g. portal.governmentcollegeibadan.com) before sharing the link widely.`
            : `Running on ${host}.`,
    },
    {
      title: "Sign-in secret",
      status: secret.length >= 32 ? "pass" : "fail",
      detail: secret.length >= 32 ? "A strong NEXTAUTH_SECRET is set." : "Set NEXTAUTH_SECRET to the output of `openssl rand -base64 32`.",
    },
    {
      title: "Demo data",
      status: demoUsers === 0 && !process.env.SEED_DEMO_DATA ? "pass" : "fail",
      detail:
        demoUsers === 0 && !process.env.SEED_DEMO_DATA
          ? "No demo accounts."
          : `${demoUsers} demo accounts (@gci.demo) are in this database${process.env.SEED_DEMO_DATA ? " and SEED_DEMO_DATA is still set" : ""}. Go live on a fresh database and remove SEED_DEMO_DATA and SEED_DEMO_PASSWORD.`,
    },
    {
      title: "Online payments",
      status: paystack.startsWith("sk_live_") ? "pass" : "warn",
      detail: paystack.startsWith("sk_live_")
        ? "Paystack live keys are set. Check the webhook is set to /api/paystack/webhook in the Paystack dashboard."
        : paystack
          ? "Paystack is in test mode (sk_test_). Switch to live keys before parents pay real money."
          : "Paystack is not connected; parents are asked to pay by transfer. Add PAYSTACK_SECRET_KEY and PAYSTACK_PUBLIC_KEY to take card payments.",
    },
    {
      title: "Administrators",
      status: admins === 0 ? "fail" : adminsToChange > 0 || admins < 2 ? "warn" : "pass",
      detail:
        admins === 0
          ? "There is no active system administrator."
          : adminsToChange > 0
            ? `${adminsToChange} administrator${adminsToChange === 1 ? " has" : "s have"} not yet replaced the temporary password.`
            : admins < 2
              ? "Only one system administrator. Add a second (e.g. the ICT officer) so the school is never locked out."
              : `${admins} system administrators.`,
    },
    {
      title: "School bank details",
      status: settings.bankName && !/to be set/i.test(settings.bankName) && settings.bankAccountNumber ? "pass" : "fail",
      detail:
        settings.bankName && !/to be set/i.test(settings.bankName) && settings.bankAccountNumber
          ? `${settings.bankName}, ${settings.bankAccountNumber}.`
          : "Add the school's bank, account name and number below; parents see them on every bill.",
    },
    {
      title: "Current term",
      status: !term ? "fail" : term.startsOn && term.endsOn && term.feesDueOn ? "pass" : "warn",
      detail: !term
        ? "Make a term current under Sessions & Terms."
        : term.startsOn && term.endsOn && term.feesDueOn
          ? "Term dates and the fees due date are set."
          : "Set the term's start and end dates and the fees due date under Sessions & Terms.",
    },
    {
      title: "Staff and students",
      status: staff > 0 && students > 0 ? "pass" : "warn",
      detail: `${staff} staff logins and ${students} students (not counting demo accounts). Add staff under Staff & Logins and import students from the school's spreadsheet.`,
    },
    {
      title: "Backups",
      status: "warn",
      detail:
        "Confirm daily backups are switched on for the Railway Postgres database (Railway → Postgres → Backups). The portal cannot check this itself.",
    },
    {
      title: "Text messages and email",
      status: "warn",
      detail:
        "Not connected yet: notices reach families only inside the portal, and forgotten passwords are reset by the ICT office. Choose an SMS/email provider to add alerts and self-service resets.",
    },
  ]
}
