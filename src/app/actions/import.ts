"use server"

import { revalidatePath } from "next/cache"
import { assertCapability } from "@/lib/session"
import { runAction, ok, fail } from "@/lib/actions"
import type { ActionState } from "@/lib/action-state"
import { checkImport, runImport } from "@/lib/student-import"
import { writeAudit } from "@/lib/audit"

/** Check (dry run) or import a students CSV. Importing happens only when every row passes. */
export async function importStudents(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await assertCapability("students.import")
    const text = String(form.get("csv") ?? "")
    if (!text.trim()) return fail("Choose a CSV file or paste the sheet first.")
    const { rows, fatal } = await checkImport(text)
    if (fatal) return fail(fatal)
    const problems = rows
      .filter((r) => r.errors.length)
      .map((r) => ({ line: r.line, name: `${r.firstName} ${r.surname}`.trim(), errors: r.errors }))
    const summary = {
      total: rows.length,
      boarders: rows.filter((r) => r.isBoarder).length,
      withParent: rows.filter((r) => r.parentEmail).length,
    }

    if (form.get("mode") !== "import" || problems.length) {
      return problems.length
        ? {
            ok: false,
            message: `${problems.length} of ${rows.length} rows need fixing before anything is imported.`,
            at: Date.now(),
            data: { problems, summary },
          }
        : ok(`All ${rows.length} rows look good. Press Import to create them.`, { problems: [], summary, ready: true })
    }

    const credentials = await runImport(rows)
    await writeAudit({ userId: user.id, action: "CREATE", entityType: "Student", entityId: "import", detail: summary })
    revalidatePath("/students")
    return ok(`${rows.length} students imported. Download the logins now: the temporary passwords are shown only once.`, {
      credentials,
      summary,
      done: true,
    })
  })
}
