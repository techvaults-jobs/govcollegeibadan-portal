import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { PublicShell } from "@/components/layout/public-shell"
import { PrintButton } from "@/components/forms/print-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export const metadata: Metadata = { title: "Application received" }

export default async function SubmittedPage({ searchParams }: { searchParams: Promise<{ no?: string }> }) {
  const { no } = await searchParams
  return (
    <PublicShell>
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-4 p-6 text-center sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="text-2xl font-bold text-navy">Application received</h1>
          <p className="text-muted-foreground">
            Keep this number. You need it, with your mobile number, to check the application&apos;s progress.
          </p>
          <p className="rounded-lg border-2 border-dashed border-gold bg-gold-50 px-4 py-3 font-mono text-xl font-bold tracking-wide text-navy">
            {no ?? "—"}
          </p>
          <div className="no-print flex flex-col gap-2 sm:flex-row sm:justify-center">
            <PrintButton>Print this page</PrintButton>
            <Button asChild variant="outline">
              <Link href={`/apply/status${no ? `?no=${encodeURIComponent(no)}` : ""}`}>Check progress</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </PublicShell>
  )
}
