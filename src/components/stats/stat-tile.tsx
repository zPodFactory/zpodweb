import type { ReactNode } from "react"
import { Meter } from "@/components/stats/meter"
import { StatHint } from "@/components/stats/stat-hint"
import { cn } from "@/lib/utils"

/** A tile picked as a filter: the theme's mauve ring, the same on every page */
export const SELECTED_TILE = "ring-2 ring-[#cba6f7]/70"

/**
 * A labeled number with a caption, and a chart or list under it. With a color it takes the
 * zPod Usage tab's look: a swatch before the label, a big number in that color, and an optional
 * bar against a capacity.
 */
export function StatTile({
  label,
  value,
  unit,
  caption,
  color,
  bar,
  hint,
  onClick,
  action,
  meter,
  children,
  className,
}: {
  label: string
  value?: ReactNode
  unit?: string
  caption?: ReactNode
  color?: string
  bar?: { value: number; of: number; hint?: ReactNode; color?: string; pct?: boolean; label?: string }
  /** A hover card on the number: what is behind it */
  hint?: ReactNode
  /** The tile is a link or a filter */
  onClick?: () => void
  /** A small link-like word at the top right ("open list →") */
  action?: ReactNode
  /** A custom bar in the bar's place (e.g. a two-part split) */
  meter?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const figure =
    value === undefined ? null : (
      <p className={"text-[28px] font-semibold leading-none tabular-nums"} style={color ? { color } : undefined}>
        {value}
        {unit && <span className="ml-1 text-base font-semibold text-muted-foreground">{unit}</span>}
      </p>
    )
  const Tag = onClick ? "button" : "div"
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-w-0 flex-col text-left",
        "gap-2.5 rounded-xl bg-card px-4 py-4",
        onClick && "transition-colors hover:border-[#585b70] hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className={"text-xs uppercase tracking-[0.08em] text-[#a6adc8]"}>{label}</p>
        {action}
      </div>
      {figure &&
        (hint ? (
          <StatHint hint={hint} className="self-start">
            {figure}
          </StatHint>
        ) : (
          figure
        ))}
      {bar && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Meter value={bar.value} of={bar.of} color={bar.color ?? color ?? "#89b4fa"} hint={bar.hint} showPct={false} />
          </div>
          {(bar.pct || bar.label) && (
            <span className="shrink-0 text-[11px] tabular-nums text-[#a6adc8]">{bar.label ?? `${Math.round((bar.value / (bar.of || 1)) * 100)}%`}</span>
          )}
        </div>
      )}
      {meter}
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
      {children && <div className="mt-auto">{children}</div>}
    </Tag>
  )
}

/** A titled panel for a chart or a table; its body fills the panel's height */
export function StatPanel({ id, title, hint, actions, children, className }: { id?: string; title: string; hint?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div id={id} className={cn("flex min-w-0 flex-col rounded-xl bg-card p-4", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="flex items-center gap-3">
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
          {actions}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}
