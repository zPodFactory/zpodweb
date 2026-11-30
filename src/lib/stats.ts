import type { StatsBucketSize, StatsRange, UsageResolution } from "@/types"
import { usePreferencesStore } from "@/stores/preferences-store"

/** 45m, 3h 20m, 4d 20h */
export function formatLifetime(seconds: number | null): string {
  if (seconds === null) return "—"
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`
}

/** 41s, 6m 41s, 1h 12m */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`
}

/** The API's naive UTC timestamps as dates */
export function parseUtc(ts: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`)
}

const RANGE_KEY = "zpodweb:stats-range"

/** The range Preferences fixes, else the one last picked in this browser (Factory strip, Metrics) */
export function loadStatsRange(): StatsRange {
  const fixed = usePreferencesStore.getState().statsRangeDefault
  if (fixed !== "last") return fixed
  try {
    const v = localStorage.getItem(RANGE_KEY)
    if (v === "24h" || v === "7d" || v === "30d" || v === "12m") return v
  } catch {
    /* storage unavailable: use the default */
  }
  return "30d"
}

export function saveStatsRange(range: StatsRange) {
  try {
    localStorage.setItem(RANGE_KEY, range)
  } catch {
    /* not remembered, that's all */
  }
}

const BUCKET_FORMAT: Record<StatsBucketSize, Intl.DateTimeFormatOptions> = {
  hour: { weekday: "short", hour: "2-digit", minute: "2-digit" },
  day: { weekday: "short", day: "numeric", month: "short" },
  week: { day: "numeric", month: "short" },
  month: { month: "short", year: "numeric" },
}

/** Each bucket start as a label, in the answer's time zone ("Mon 3 Nov", "Week of 3 Nov", "Nov 2026") */
export function bucketLabels(bucket: StatsBucketSize, tz: string, starts: string[]): string[] {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...BUCKET_FORMAT[bucket] })
  const prefix = bucket === "week" ? "Week of " : ""
  return starts.map((s) => prefix + fmt.format(new Date(s)))
}

/** Short axis labels: "3 Nov" for days and weeks, "Nov" for months */
export function bucketTicks(bucket: StatsBucketSize, tz: string, starts: string[]): string[] {
  const opts: Intl.DateTimeFormatOptions =
    bucket === "month" ? { month: "short" } : bucket === "hour" ? { hour: "2-digit" } : { day: "numeric", month: "short" }
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...opts })
  return starts.map((s) => fmt.format(new Date(s)))
}

const ALL_KEY = "zpodweb:stats-include-excluded"

/** Whether this browser asked to count the zPods and users the instance leaves out (e.g. e2e-) */
export function loadStatsAll(): boolean {
  try {
    return localStorage.getItem(ALL_KEY) === "1"
  } catch {
    return false
  }
}

export function saveStatsAll(all: boolean) {
  try {
    if (all) localStorage.setItem(ALL_KEY, "1")
    else localStorage.removeItem(ALL_KEY)
  } catch {
    /* not remembered, that's all */
  }
}

const USAGE_RANGE_KEY = "zpodweb:usage-range"
/** The ranges offered for the usage history */
export const USAGE_RANGES: StatsRange[] = ["24h", "7d", "30d", "12m"]

/** The range last picked for the vSphere usage history (endpoints, zPod resources); 24h by default */
export function loadUsageRange(): StatsRange {
  const fixed = usePreferencesStore.getState().usageRangeDefault
  if (fixed !== "last" && USAGE_RANGES.includes(fixed)) return fixed
  try {
    const v = localStorage.getItem(USAGE_RANGE_KEY) as StatsRange | null
    if (v && USAGE_RANGES.includes(v)) return v
  } catch {
    /* storage unavailable: use the default */
  }
  return "24h"
}

export function saveUsageRange(range: StatsRange) {
  try {
    localStorage.setItem(USAGE_RANGE_KEY, range)
  } catch {
    /* not remembered, that's all */
  }
}

/** "per 5 minutes" / "per hour" / "per day" */
export function resolutionLabel(resolution: UsageResolution): string {
  return resolution === "5m" ? "per 5 minutes" : resolution === "1h" ? "per hour" : "per day"
}

/** A size in GB as [number, unit], in TB at or above 1000 GB: ["319", "GB"], ["2.4", "TB"] */
export function gbParts(gb: number): [string, "GB" | "TB"] {
  if (gb >= 1000) return [(gb / 1024).toFixed(1), "TB"]
  return [gb.toFixed(gb < 10 ? 1 : 0), "GB"]
}

/** A size in GB with its unit, in TB at or above 1000 GB: "319 GB", "2.4 TB" */
export function formatGb(gb: number): string {
  return gbParts(gb).join(" ")
}

/** A compact GB axis tick, the unit in the chart's title: "319", "2.4T" */
export function gbTick(gb: number): string {
  return gb >= 1000 ? `${(gb / 1024).toFixed(1)}T` : String(Math.round(gb))
}
