/** What every form action returns. `at` changes on every answer, so the same message twice still shows. */
export type ActionState = { ok: boolean; message: string; at: number; data?: Record<string, unknown> } | null

export const initialState: ActionState = null
