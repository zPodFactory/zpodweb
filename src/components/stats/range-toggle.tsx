import type { StatsRange } from "@/types"
import { cn } from "@/lib/utils"

const STATS_RANGES: { value: StatsRange; label: string; title: string }[] = [
  { value: "24h", label: "24h", title: "Last 24 hours" },
  { value: "7d", label: "7d", title: "Last 7 days, per day" },
  { value: "30d", label: "30d", title: "Last 30 days, per day" },
  { value: "12m", label: "12m", title: "Last 12 months, per month" },
]

const DEFAULT_RANGES: StatsRange[] = ["24h", "7d", "30d", "12m"]

/** A segmented range switch, 24h / 7d / 30d / 12m unless told otherwise */
export function RangeToggle({
  value,
  onChange,
  ranges = DEFAULT_RANGES,
}: {
  value: StatsRange
  onChange: (range: StatsRange) => void
  ranges?: StatsRange[]
}) {
  return (
    <div role="group" aria-label="Time range" className="inline-flex rounded-md border bg-muted/40 p-0.5">
      {STATS_RANGES.filter((r) => ranges.includes(r.value)).map((r) => (
        <button
          key={r.value}
          type="button"
          aria-label={r.title}
          aria-pressed={value === r.value}
          onClick={() => onChange(r.value)}
          className={cn(
            "rounded px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === r.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  )
}
