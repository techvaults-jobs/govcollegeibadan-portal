import type { Metadata } from "next"
import { submitApplication } from "@/app/actions/admissions"
import { CLASS_LEVELS, levelLabel } from "@/lib/options"
import { lagosToday } from "@/lib/utils"
import { PublicShell } from "@/components/layout/public-shell"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

export const metadata: Metadata = { title: "Apply for admission", description: "Apply online for admission to Government College Ibadan." }

export default function ApplyPage() {
  const today = lagosToday()
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold-700">Admissions</p>
          <h1 className="gold-rule mt-1 text-3xl font-bold text-navy sm:text-4xl">Apply for admission</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Fill in this form to apply for a place at Government College Ibadan. You will get an application number to check its progress,
            and the school will invite shortlisted children to the entrance examination.
          </p>
        </div>
        <ActionForm action={submitApplication} className="space-y-6">
          {/* A field people never see: robots fill it in, and their applications are refused. */}
          <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" tabIndex={-1} autoComplete="off" />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>The child</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Surname" htmlFor="lastName">
                <Input id="lastName" name="lastName" required maxLength={60} autoComplete="family-name" />
              </Field>
              <Field label="First name" htmlFor="firstName">
                <Input id="firstName" name="firstName" required maxLength={60} autoComplete="given-name" />
              </Field>
              <Field label="Other names" htmlFor="otherNames">
                <Input id="otherNames" name="otherNames" maxLength={60} />
              </Field>
              <Field label="Gender" htmlFor="gender">
                <Select id="gender" name="gender" defaultValue="MALE">
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </Select>
              </Field>
              <Field label="Date of birth" htmlFor="dateOfBirth">
                <Input id="dateOfBirth" name="dateOfBirth" type="date" max={today} required />
              </Field>
              <Field label="Class applying for" htmlFor="level" hint="JSS 1 for new entrants; other classes for transfers.">
                <Select id="level" name="level" defaultValue="JSS1">
                  {CLASS_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {levelLabel(l)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Current or last school" htmlFor="currentSchool">
                <Input id="currentSchool" name="currentSchool" maxLength={120} />
              </Field>
              <Field label="Boarding" htmlFor="boarder">
                <Select id="boarder" name="boarder" defaultValue="yes">
                  <option value="yes">Boarder</option>
                  <option value="no">Day student</option>
                </Select>
              </Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Parent or guardian</CardTitle>
              <CardDescription>The school uses these details for the exam invitation and the decision.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="parentName">
                <Input id="parentName" name="parentName" required maxLength={80} autoComplete="name" />
              </Field>
              <Field label="Relationship" htmlFor="relationship">
                <Select id="relationship" name="relationship" defaultValue="Parent">
                  {["Parent", "Father", "Mother", "Guardian", "Other"].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Mobile number" htmlFor="parentPhone" hint="Used with the application number to check progress.">
                <Input
                  id="parentPhone"
                  name="parentPhone"
                  inputMode="tel"
                  required
                  maxLength={20}
                  placeholder="0803 123 4567"
                  autoComplete="tel"
                />
              </Field>
              <Field label="Email (optional)" htmlFor="parentEmail" hint="Becomes your parent login if your child is admitted.">
                <Input id="parentEmail" name="parentEmail" type="email" maxLength={120} autoComplete="email" />
              </Field>
              <Field label="Home address" htmlFor="address" className="sm:col-span-2">
                <Textarea id="address" name="address" rows={2} maxLength={300} autoComplete="street-address" />
              </Field>
            </CardContent>
          </Card>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 accent-maroon" />I confirm these details are correct
            and agree that the school may use them to process this application.
          </label>
          <SubmitButton size="lg" className="w-full sm:w-auto">
            Submit application
          </SubmitButton>
        </ActionForm>
      </div>
    </PublicShell>
  )
}
