import Link from "next/link"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold">404</p>
      <h1 className="text-3xl font-bold text-navy">Page not found</h1>
      <p className="text-sm text-muted-foreground">The page you asked for is not here, or you do not have access to it.</p>
      <Button asChild className="mt-4">
        <Link href="/dashboard">Back to dashboard</Link>
      </Button>
    </div>
  )
}
