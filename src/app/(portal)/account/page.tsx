import type { Metadata } from "next"
import { requireUser } from "@/lib/session"
import { ROLE_LABELS } from "@/lib/roles"
import { PageHeader } from "@/components/layout/page-header"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { PasswordForm } from "./password-form"

export const metadata: Metadata = { title: "My Account" }

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const user = await requireUser()
  const { first } = await searchParams
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="My Account" description={`${user.name} · ${ROLE_LABELS[user.role]} · ${user.email ?? user.username}`} />
      {user.mustChangePassword ? (
        <p className="rounded-md border border-gold bg-gold-50 px-4 py-3 text-sm text-navy">
          {first ? "Welcome to the GCI Portal. " : ""}You are using a temporary password. Choose your own password to continue.
        </p>
      ) : null}
      <Card id="password" className="scroll-mt-24">
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>At least 8 characters, with letters and numbers. You will sign in again afterwards.</CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordForm />
        </CardContent>
      </Card>
    </div>
  )
}
