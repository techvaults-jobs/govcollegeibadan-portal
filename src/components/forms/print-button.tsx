"use client"

import { Button, type ButtonProps } from "@/components/ui/button"

export function PrintButton({ children, ...props }: ButtonProps) {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()} {...props}>
      {children}
    </Button>
  )
}
