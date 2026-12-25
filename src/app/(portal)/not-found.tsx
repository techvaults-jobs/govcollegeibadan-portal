import Link from "next/link"
import { SearchX } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function PortalNotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-navy-50 text-navy">
        <SearchX className="h-7 w-7" />
      </span>
      <h1 className="mt-5 font-heading text-2xl font-bold text-navy">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        That record does not exist, was removed, or is not part of what your login can see.
      </p>
      <Button asChild className="mt-6">
        <Link href="/dashboard">Back to dashboard</Link>
      </Button>
    </div>
  )
}
