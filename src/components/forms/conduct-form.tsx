"use client"

import { useState } from "react"
import { Award, ShieldAlert } from "lucide-react"
import { recordConduct } from "@/app/actions/conduct"
import { INCIDENT_CATEGORIES, MERIT_CATEGORIES, SANCTIONS } from "@/lib/options"
import { cn } from "@/lib/utils"
import { ActionForm, SubmitButton } from "@/components/forms/action-form"
import { StudentPicker } from "@/components/forms/remote-picker"
import { Combobox } from "@/components/ui/combobox"
import { Input, Select, Textarea } from "@/components/ui/input"
import { Field } from "@/components/ui/label"

/** Record a merit or an incident; the categories (and a sanction, for incidents) follow the choice. */
export function ConductForm() {
  const [kind, setKind] = useState<"MERIT" | "INCIDENT">("MERIT")
  const merit = kind === "MERIT"
  return (
    <ActionForm action={recordConduct} resetOnSuccess onSuccess={() => setKind("MERIT")} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Merit or incident">
        {(
          [
            ["MERIT", "Merit", Award, "border-emerald-600 bg-emerald-50 text-emerald-800"],
            ["INCIDENT", "Incident", ShieldAlert, "border-maroon bg-maroon-50 text-maroon"],
          ] as const
        ).map(([value, label, Icon, on]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => setKind(value)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-md border-2 px-3 py-2.5 text-sm font-semibold transition-colors",
              kind === value ? on : "border-border text-muted-foreground hover:bg-muted"
            )}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <Field label="Student" htmlFor="student">
        <StudentPicker />
      </Field>
      <Field label={merit ? "For" : "What happened"} htmlFor="category">
        <Combobox
          key={kind}
          id="category"
          name="category"
          required
          placeholder="Type or choose"
          options={(merit ? MERIT_CATEGORIES : INCIDENT_CATEGORIES).map((c) => ({ value: c, label: c }))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={merit ? "Points (1–5)" : "Points off (1–10)"} htmlFor="points">
          <Input key={kind} id="points" name="points" type="number" min={1} max={merit ? 5 : 10} defaultValue={merit ? 1 : 2} required />
        </Field>
        {merit ? null : (
          <Field label="Sanction" htmlFor="sanction">
            <Select id="sanction" name="sanction" defaultValue="">
              <option value="">None</option>
              {SANCTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <Field label="Details" htmlFor="description">
        <Textarea
          id="description"
          name="description"
          rows={3}
          maxLength={500}
          required
          placeholder={merit ? "Came first in the inter-house quiz." : "Arrived 40 minutes late to prep without permission."}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="familyTold" defaultChecked className="h-4 w-4 accent-maroon" /> Tell the family (a notification)
      </label>
      <SubmitButton variant={merit ? "default" : "destructive"}>{merit ? "Record merit" : "Record incident"}</SubmitButton>
    </ActionForm>
  )
}
