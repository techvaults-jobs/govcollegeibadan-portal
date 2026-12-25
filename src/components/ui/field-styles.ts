/**
 * The one look for every box a person types into or picks from, so a form
 * reads as one piece. `aria-invalid` turns it red.
 */
export const fieldBase =
  "w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-[0_1px_2px_rgb(0_25_56_/_0.04)] " +
  "transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 hover:border-foreground/30 " +
  "focus-visible:outline-none focus-visible:border-secondary focus-visible:ring-4 focus-visible:ring-ring/15 " +
  "aria-[invalid=true]:border-destructive disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70"
