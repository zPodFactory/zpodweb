import { useState } from "react"
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ABOVE_PLOT, ABOVE_PLOT_CARD, HINT_ROWS, HINT_VALUE, HOVER_CARD_CLASS, ROW_TOTAL } from "@/lib/hover"
import { MEMORY_LAYERS, splitMemory, type MemoryReading, type MemorySplit } from "@/lib/memory"
import { formatGb, gbTick, parseUtc } from "@/lib/stats"
import { cn, tzOption } from "@/lib/utils"
import type { UsageResolution } from "@/types"

type Sample = MemoryReading & { ts: string }
type Point = { t: number; alloc: number } & MemorySplit

function BreakdownTooltip({ active, payload, scale }: { active?: boolean; payload?: { payload: Point }[]; scale: "allocated" | "used" }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const when = new Intl.DateTimeFormat("en-GB", { ...tzOption(), weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(p.t)
  // top of the stack first, as it reads on the chart
  const layers = [...MEMORY_LAYERS].reverse().filter((l) => (scale === "allocated" || l.key !== "notBacked") && (p[l.key] > 0.05 || l.key === "active" || l.key === "idle"))
  return (
    <div className={`${HOVER_CARD_CLASS} ${ABOVE_PLOT_CARD}`}>
      <div className="mb-0.5 text-muted-foreground">{when}</div>
      <div className={HINT_ROWS}>
        {layers.map((l) => (
          <div key={l.key} className="contents">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: l.color, opacity: l.opacity ?? 1 }} />
            <span className="text-muted-foreground">{l.label}</span>
            <span className={HINT_VALUE}>{formatGb(p[l.key])}</span>
          </div>
        ))}
        <span className={ROW_TOTAL} />
        <span className={`${ROW_TOTAL} text-muted-foreground`}>consumed of {formatGb(p.alloc)} allocated</span>
        <span className={`${ROW_TOTAL} ${HINT_VALUE}`}>{formatGb(p.active + p.idle)}</span>
      </div>
    </div>
  )
}

/** The zPod's memory over time as a stack: active, idle consumed, reclaimed (balloon, compressed,
 *  swapped), shared by TPS and not backed, against what is allocated, or fitted to what is used */
export function MemoryBreakdown({ samples, resolution }: { samples: Sample[]; resolution: UsageResolution }) {
  const [scale, setScale] = useState<"allocated" | "used">("allocated")
  const points: Point[] = samples.map((s) => {
    const split = splitMemory(s)
    return Object.fromEntries([
      ["t", parseUtc(s.ts).getTime()],
      ["alloc", s.vmem_mb / 1024],
      ...Object.entries(split).map(([k, v]) => [k, v / 1024]),
    ]) as Point
  })
  const timeTick = new Intl.DateTimeFormat("en-GB", { ...tzOption(), ...(resolution === "1d" ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" }) })
  // TPS is read for endpoints only: no empty "shared" swatch on a zPod
  const layers = MEMORY_LAYERS.filter((l) => (scale === "allocated" || l.key !== "notBacked") && (l.key !== "shared" || points.some((p) => p.shared > 0)))
  const last = points.at(-1)
  return (
    <div className="w-[min(44rem,calc(100vw-2rem))] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Memory breakdown</span>
        <div role="group" aria-label="Scale" className="flex rounded-lg bg-[#313244]/60 p-1">
          {(["allocated", "used"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={scale === k}
              onClick={() => setScale(k)}
              className={cn("rounded-md px-3 py-1 text-xs", scale === k ? "bg-[#45475a] font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {k === "allocated" ? "To allocated" : "Fit to used"}
            </button>
          ))}
        </div>
      </div>
      {last && (
        <div className="grid grid-cols-4 gap-2">
          {[
            ["Consumed now", formatGb(last.active + last.idle)],
            ["Active", formatGb(last.active)],
            ["Reclaimed", formatGb(last.balloon + last.compressed + last.swapped)],
            ["Allocated", formatGb(last.alloc)],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">{k}</div>
              <div className="text-lg font-semibold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      )}
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={points} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#313244" />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t: number) => timeTick.format(t)} tick={{ fontSize: 10, fill: "#a6adc8" }} tickLine={false} axisLine={{ stroke: "#45475a" }} minTickGap={24} />
          <YAxis width={40} tickFormatter={gbTick} tick={{ fontSize: 10, fill: "#7f849c" }} tickLine={false} axisLine={false} />
          <Tooltip content={<BreakdownTooltip scale={scale} />} {...ABOVE_PLOT} isAnimationActive={false} />
          {layers.map((l) => (
            <Area key={l.key} dataKey={l.key} stackId="m" type="linear" stroke="#181825" strokeWidth={1} fill={l.color} fillOpacity={l.opacity ?? 1} isAnimationActive={false} />
          ))}
          {scale === "allocated" && last && <ReferenceLine y={last.alloc} stroke="#7f849c" strokeDasharray="6 5" />}
        </AreaChart>
      </ResponsiveContainer>
      <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        {layers.map((l) => (
          <span key={l.key} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: l.color, opacity: l.opacity ?? 1 }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  )
}
