"use client"

import { signOut } from "next-auth/react"
import { changePassword } from "@/app/actions/admin"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export function PasswordForm() {
  return (
    <ActionForm
      action={changePassword}
      onSuccess={() => setTimeout(() => signOut({ callbackUrl: "/login" }), 1200)}
      className="flex flex-col gap-3"
    >
      <Field label="Current password" htmlFor="currentPassword">
        <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="newPassword">
        <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label="New password again" htmlFor="confirmPassword">
        <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <SubmitButton>Change password</SubmitButton>
    </ActionForm>
  )
}
