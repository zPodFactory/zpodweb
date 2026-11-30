import type { PageTab } from "@/hooks/use-tab-param"
import { cn } from "@/lib/utils"

/** A page's tab strip, as on the Metrics and zPod pages */
export function PageTabs<K extends string>({ tabs, value, onChange, label }: { tabs: readonly PageTab<K>[]; value: K; onChange: (tab: K) => void; label: string }) {
  return (
    // The strip's line and the active underline are inset shadows, inside each box: a border pulled
    // under the strip with a negative margin overflows it, and a horizontally scrolling strip then
    // scrolls vertically too
    <div className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_hsl(var(--border))]" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn(
            "shrink-0 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            value === t.key ? "text-foreground shadow-[inset_0_-2px_0_hsl(var(--primary))]" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
