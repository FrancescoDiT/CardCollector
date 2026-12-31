"use client"

import { useRef } from "react"
import { useIsDark } from "@/lib/use-is-dark.ts"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/** Its own ring is black, and cannot be seen on a dark message. The "!" is for its style sheet, which comes after ours. */
const FOCUS = "focus-visible:ring-3! focus-visible:ring-ring/60!"

const Toaster = ({ toastOptions, ...props }: ToasterProps) => {
  const theme = useIsDark() ? "dark" : "light"
  const tapped = useRef<ReturnType<typeof setTimeout>>(undefined)

  // After a tap the browser leaves a mouse on the messages, and they wait for it to go away. No other mouse will come.
  const sendMouseAway = (event: React.PointerEvent) => {
    if (event.pointerType === "mouse") return
    const list = (event.target as Element).closest("[data-sonner-toaster]")
    clearTimeout(tapped.current)
    tapped.current = setTimeout(() => list?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })), 3000)
  }

  return (
    // Sonner gives the focus back to where it was, also when a click has just moved it to a
    // text field. A message that does not take the focus from the mouse has nothing to give back.
    <div
      className="contents"
      onMouseDown={(event) => event.preventDefault()}
      onPointerUp={sendMouseAway}
      // A message that is leaving answers no more: a second press would take the same change back twice.
      onClickCapture={(event) => (event.target as HTMLElement).closest("[data-removed=true]") && event.stopPropagation()}
    >
      <Sonner
        theme={theme}
        className="toaster group"
        icons={{
          success: (
            <CircleCheckIcon className="size-4" />
          ),
          info: (
            <InfoIcon className="size-4" />
          ),
          warning: (
            <TriangleAlertIcon className="size-4" />
          ),
          error: (
            <OctagonXIcon className="size-4" />
          ),
          loading: (
            <Loader2Icon className="size-4 animate-spin" />
          ),
        }}
        style={
          {
            "--normal-bg": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
            "--border-radius": "var(--radius)",
            fontFamily: "var(--font-app), sans-serif",
          } as React.CSSProperties
        }
        toastOptions={{
          ...toastOptions,
          classNames: {
            toast: `cn-toast ${FOCUS}`,
            actionButton: FOCUS,
            cancelButton: FOCUS,
          },
        }}
        {...props}
      />
    </div>
  )
}

export { Toaster }
