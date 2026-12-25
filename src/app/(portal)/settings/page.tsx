import type { Metadata } from "next"
import { requireCapability } from "@/lib/session"
import { can } from "@/lib/roles"
import { getSettings } from "@/lib/terms"
import { paystackConfigured } from "@/lib/paystack"
import { updateSettings } from "@/app/actions/admin"
import { PageHeader } from "@/components/layout/page-header"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export const metadata: Metadata = { title: "Settings" }

export default async function SettingsPage() {
  const user = await requireCapability("settings.manage")
  const settings = await getSettings()
  const academic = can(user.role, "results.publish")
  const money = can(user.role, "fees.manage")
  const appUrl = process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? ""
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" />
      <ActionForm action={updateSettings} className="space-y-6">
        {academic ? (
          <Card>
            <CardHeader>
              <CardTitle>Assessment</CardTitle>
              <CardDescription>How the 100 marks in each subject are split. Must add up to 100.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-3">
              <Field label="1st CA" htmlFor="ca1Max">
                <Input id="ca1Max" name="ca1Max" type="number" min={0} max={100} defaultValue={settings.ca1Max} />
              </Field>
              <Field label="2nd CA" htmlFor="ca2Max">
                <Input id="ca2Max" name="ca2Max" type="number" min={0} max={100} defaultValue={settings.ca2Max} />
              </Field>
              <Field label="Exam" htmlFor="examMax">
                <Input id="examMax" name="examMax" type="number" min={0} max={100} defaultValue={settings.examMax} />
              </Field>
            </CardContent>
          </Card>
        ) : null}
        {money ? (
          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
              <CardDescription>
                Online payments:{" "}
                {paystackConfigured() ? (
                  <Badge variant="success">Paystack connected</Badge>
                ) : (
                  <Badge variant="danger">Paystack not set up</Badge>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Bank" htmlFor="bankName">
                  <Input id="bankName" name="bankName" defaultValue={settings.bankName ?? ""} />
                </Field>
                <Field label="Account name" htmlFor="bankAccountName">
                  <Input id="bankAccountName" name="bankAccountName" defaultValue={settings.bankAccountName ?? ""} />
                </Field>
                <Field label="Account number" htmlFor="bankAccountNumber">
                  <Input
                    id="bankAccountNumber"
                    name="bankAccountNumber"
                    inputMode="numeric"
                    defaultValue={settings.bankAccountNumber ?? ""}
                  />
                </Field>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="passPaystackFee" defaultChecked={settings.passPaystackFee} className="mt-0.5 accent-maroon" />
                <span>
                  Add Paystack&apos;s processing fee to what parents pay online
                  <span className="block text-xs text-muted-foreground">
                    1.5% + ₦100 (₦100 waived under ₦2,500), capped at ₦2,000. Off means the school absorbs it.
                  </span>
                </span>
              </label>
              <p className="rounded-md bg-muted px-3 py-2 text-xs">
                Paystack webhook URL: <span className="select-all font-mono">{appUrl}/api/paystack/webhook</span>
                <br />
                Callback URL: <span className="select-all font-mono">{appUrl}/payments/callback</span>
              </p>
            </CardContent>
          </Card>
        ) : null}
        <SubmitButton>Save settings</SubmitButton>
      </ActionForm>
    </div>
  )
}
