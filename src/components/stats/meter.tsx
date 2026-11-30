import type { ReactNode } from "react"
import { StatHint } from "@/components/stats/stat-hint"
import { cn } from "@/lib/utils"

/**
 * A share of a capacity: a bordered track for the full width, so the empty part always reads,
 * the fill in the metric's color and the percentage beside it.
 */
export function Meter({
  value,
  of,
  color,
  title,
  showPct = true,
  hint,
  className,
}: {
  value: number
  of: number
  color: string
  title?: string
  showPct?: boolean
  /** A hover card explaining the numbers, in place of the plain title */
  hint?: ReactNode
  className?: string
}) {
  const pct = of > 0 ? (value / of) * 100 : 0
  const bar = (
    <div className={cn("flex items-center gap-2", className)} data-hint={hint ? undefined : title}>
      <div
        className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#45475a]"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label={title}
      >
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: color }} />
      </div>
      {showPct && <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{Math.round(pct)}%</span>}
    </div>
  )
  return hint ? (
    <StatHint hint={hint} className="block">
      {bar}
    </StatHint>
  ) : (
    bar
  )
}
