"use client"

import * as React from "react"
import * as Menu from "@radix-ui/react-dropdown-menu"
import { cn } from "@/lib/utils"

/**
 * Not modal: a header menu need not trap focus or block the page, and a modal
 * menu whose item navigates away can leave the next opening unclickable.
 */
export function Dropdown(props: React.ComponentProps<typeof Menu.Root>) {
  return <Menu.Root modal={false} {...props} />
}
export const DropdownTrigger = Menu.Trigger

/** A menu panel anchored to its trigger: opens on click or Enter, arrows move, Escape closes. */
export function DropdownContent({
  className,
  align = "end",
  children,
}: {
  className?: string
  align?: "start" | "end"
  children: React.ReactNode
}) {
  return (
    <Menu.Portal>
      <Menu.Content
        align={align}
        sideOffset={8}
        collisionPadding={12}
        className={cn(
          "z-50 min-w-56 overflow-hidden rounded-xl border bg-card p-1.5 text-sm shadow-xl",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2",
          className
        )}
      >
        {children}
      </Menu.Content>
    </Menu.Portal>
  )
}

export function DropdownItem({ className, ...props }: React.ComponentProps<typeof Menu.Item>) {
  return (
    <Menu.Item
      className={cn(
        "flex cursor-pointer select-none items-center gap-2.5 rounded-md px-3 py-2 outline-none transition-colors data-[highlighted]:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export function DropdownLabel({ className, ...props }: React.ComponentProps<typeof Menu.Label>) {
  return <Menu.Label className={cn("px-3 py-2", className)} {...props} />
}

export function DropdownSeparator() {
  return <Menu.Separator className="my-1.5 h-px bg-border" />
}
