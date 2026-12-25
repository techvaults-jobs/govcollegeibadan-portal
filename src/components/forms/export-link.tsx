import { Download } from "lucide-react"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

/** A spreadsheet download (CSV that opens in Excel or Google Sheets). */
export function ExportLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} download className={cn(buttonVariants({ variant: "outline" }))}>
      <Download /> {children}
    </a>
  )
}
