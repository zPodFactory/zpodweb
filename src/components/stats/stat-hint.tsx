import { useRef, useState, type ReactNode } from "react"
import * as HoverCardPrimitive from "@radix-ui/react-hover-card"
import { cn } from "@/lib/utils"

/** One line of a hint: an optional swatch, the value and what it is, as in the chart tooltips */
export interface HintRow {
  label: string
  value: ReactNode
  color?: string
}

/** The explanation of a figure or a bar: label first, then its value (a swatch before it when
 *  the row has a colour); a row with no label is a note across the card */
export function HintCard({ title, rows }: { title?: ReactNode; rows: HintRow[] }) {
  // one coloured row keeps a swatch slot on every row, so the values stay aligned
  const swatches = rows.some((r) => r.label && r.color)
  return (
    <div>
      {title && <div className="mb-1 font-medium text-foreground">{title}</div>}
      <div className="grid max-w-[28rem] grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {rows.map((r, i) =>
          r.label ? (
            <div key={`${i}:${r.label}`} className="contents">
              <span className="text-muted-foreground">{r.label}</span>
              <span className="flex items-center gap-1.5 break-all font-medium tabular-nums text-foreground">
                {swatches && <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: r.color ?? "transparent" }} />}
                {r.value}
              </span>
            </div>
          ) : (
            <span key={i} className="col-span-2 mb-0.5 text-muted-foreground">
              {r.value}
            </span>
          )
        )}
      </div>
    </div>
  )
}

/**
 * A hover card over a figure or a bar: opens on hover (quickly, it explains what is under the
 * cursor), on keyboard focus, and on tap, so it reads on touch too.
 */
export function StatHint({ hint, children, className }: { hint: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  return (
    <HoverCardPrimitive.Root open={open} onOpenChange={setOpen} openDelay={150} closeDelay={80}>
      <HoverCardPrimitive.Trigger asChild>
        <span
          data-stat-hint
          role="button"
          tabIndex={0}
          onClick={() => setOpen((o) => !o)}
          onFocus={() => setOpen(true)}
          // focus moving into the card (its copy button, a link) keeps it open
          onBlur={(e) => {
            if (!content.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
          }}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className={cn("cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
        >
          {children}
        </span>
      </HoverCardPrimitive.Trigger>
      <HoverCardPrimitive.Portal>
        <HoverCardPrimitive.Content
          ref={content}
          sideOffset={6}
          collisionPadding={8}
          className="z-[70] w-max max-w-[calc(100vw-1rem)] rounded-[10px] border border-[#45475a] bg-[#11111b] px-2.5 py-1.5 text-xs shadow-lg shadow-black/30 outline-none"
        >
          {hint}
        </HoverCardPrimitive.Content>
      </HoverCardPrimitive.Portal>
    </HoverCardPrimitive.Root>
  )
}
