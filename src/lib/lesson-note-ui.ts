import type { LessonNoteStatus } from "@prisma/client"

export const NOTE_STATUS: Record<LessonNoteStatus | "MISSING", { label: string; tone: "warning" | "success" | "danger" | "muted" }> = {
  MISSING: { label: "Not written", tone: "muted" },
  SUBMITTED: { label: "Waiting for review", tone: "warning" },
  RETURNED: { label: "Returned, needs changes", tone: "danger" },
  APPROVED: { label: "Approved", tone: "success" },
}
