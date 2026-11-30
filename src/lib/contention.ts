/** Rule-of-thumb contention thresholds, shared by the endpoint tiles and the per-host table */
export type Level = "fine" | "warn" | "critical"

export const LEVEL_COLOR: Record<Level, string> = { fine: "#a6e3a1", warn: "#f9e2af", critical: "#f38ba8" }

/** CPU ready and CPU latency: < 2 % fine, 2–5 % worth a look, > 5 % contended */
export function cpuLevel(pct: number | null | undefined): Level | null {
  return pct == null ? null : pct > 5 ? "critical" : pct >= 2 ? "warn" : "fine"
}

/** Memory latency: 0 fine, > 0 worth a look, > 1 % contended */
export function memLatencyLevel(pct: number | null | undefined): Level | null {
  return pct == null ? null : pct > 1 ? "critical" : pct > 0 ? "warn" : "fine"
}

/** Disk latency: < 10 ms fine, 10–20 ms worth a look, > 20 ms contended */
export function diskLevel(ms: number | null | undefined): Level | null {
  return ms == null ? null : ms > 20 ? "critical" : ms >= 10 ? "warn" : "fine"
}

export const CPU_RULES = { fine: "< 2%", warn: "2 – 5%", critical: "> 5%" }
export const MEM_LATENCY_RULES = { fine: "0%", warn: "> 0%", critical: "> 1%" }
export const DISK_RULES = { fine: "< 10 ms", warn: "10 – 20 ms", critical: "> 20 ms" }

export function formatPct(v: number | null | undefined): string {
  return v == null ? "—" : `${v < 10 ? v.toFixed(2) : v.toFixed(1)}%`
}

/** "fully automated", "partially automated", "manual", or "off" */
export function drsLabel(enabled: boolean | null | undefined, behavior: string | null | undefined): string {
  if (enabled === false) return "off"
  if (enabled == null) return "unknown"
  return behavior === "fullyAutomated" ? "fully automated" : behavior === "partiallyAutomated" ? "partially automated" : behavior === "manual" ? "manual" : (behavior ?? "on")
}
