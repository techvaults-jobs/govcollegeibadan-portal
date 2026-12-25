"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { AlertCircle, CheckCircle2, Download, FileUp, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { importStudents } from "@/app/actions/import"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/input"
import type { ActionState } from "@/lib/action-state"

type Problem = { line: number; name: string; errors: string[] }
type Credential = { kind: string; name: string; login: string; password: string; student: string }

function Submit({ mode, children, disabled }: { mode: string; children: React.ReactNode; disabled?: boolean }) {
  const { pending, data } = useFormStatus()
  const mine = pending && data?.get("mode") === mode
  return (
    <Button
      type="submit"
      name="mode"
      value={mode}
      variant={mode === "import" ? "default" : "secondary"}
      disabled={pending || disabled}
      className="flex-1 sm:flex-none"
    >
      {mine ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  )
}

function downloadCredentials(rows: Credential[]) {
  const csv =
    "﻿" +
    [["Type", "Name", "Login", "Temporary password", "Student"], ...rows.map((r) => [r.kind, r.name, r.login, r.password, r.student])]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n")
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  const a = document.createElement("a")
  a.href = url
  a.download = `gci-new-logins-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function ImportForm() {
  const [csv, setCsv] = useState("")
  const [state, action] = useActionState<ActionState, FormData>(async (prev, form) => {
    const result = await importStudents(prev, form)
    if (result?.data?.done) setCsv("")
    return result
  }, null)
  const [fileName, setFileName] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const problems = (state?.data?.problems as Problem[] | undefined) ?? []
  const credentials = (state?.data?.credentials as Credential[] | undefined) ?? []
  const ready = !!state?.data?.ready
  const done = !!state?.data?.done

  useEffect(() => {
    if (!state) return
    if (state.ok) toast.success(state.message)
    else toast.error(state.message)
  }, [state])

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <form action={action} className="space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              setFileName(file.name)
              setCsv(await file.text())
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-input px-4 py-8 text-center hover:border-secondary hover:bg-muted/40"
          >
            <FileUp className="h-8 w-8 text-navy" />
            <span className="font-semibold text-navy">{fileName ?? "Choose a CSV file"}</span>
            <span className="text-xs text-muted-foreground">
              {csv ? `${csv.trim().split(/\r?\n/).length - 1} rows read` : "or paste the sheet below"}
            </span>
          </button>
          <Textarea
            name="csv"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            rows={6}
            placeholder="surname,first_name,class,…"
            className="font-mono text-xs"
            aria-label="CSV contents"
          />
          <div className="flex flex-wrap gap-2">
            <Submit mode="check" disabled={!csv.trim()}>
              Check
            </Submit>
            <Submit mode="import" disabled={!ready || !csv.trim()}>
              Import students
            </Submit>
          </div>
        </form>

        {problems.length ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="flex items-center gap-2 font-semibold text-red-800">
              <AlertCircle className="h-4 w-4" /> {problems.length} rows need fixing
            </p>
            <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto text-sm text-red-900">
              {problems.map((p) => (
                <li key={p.line}>
                  <strong>Line {p.line}</strong>
                  {p.name ? ` (${p.name})` : ""}: {p.errors.join("; ")}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {ready && !done ? (
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Every row passed. Press Import students.
          </p>
        ) : null}
        {done && credentials.length ? (
          <div className="rounded-lg border border-gold bg-gold-50 p-4">
            <p className="font-semibold text-navy">{credentials.filter((c) => c.kind === "Student").length} students imported</p>
            <p className="mt-1 text-sm">
              Download the logins now and share them with each family. The temporary passwords cannot be shown again; each person must
              change theirs at first sign-in.
            </p>
            <Button className="mt-3" onClick={() => downloadCredentials(credentials)}>
              <Download /> Download logins ({credentials.length})
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
