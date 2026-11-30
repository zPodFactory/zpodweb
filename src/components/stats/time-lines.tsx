import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { parseUtc } from "@/lib/stats"
import { ABOVE_PLOT, ABOVE_PLOT_CARD, HINT_ROWS, HINT_VALUE, HOVER_CARD_CLASS } from "@/lib/hover"
import type { UsageResolution } from "@/types"
import { tzOption } from "@/lib/utils"

export interface LineSeries {
  key: string
  label: string
  color: string
  /** A thin dashed line, e.g. the period's peak behind its average */
  faint?: boolean
  /** Pushed back while another series is highlighted */
  dim?: boolean
}

type Sample = { ts: string }
type Point = { t: number; _i?: number } & Record<string, number | null>

/** An extra line of a chart's tooltip, under the series */
export interface TooltipRow {
  label: string
  value: string
  color?: string
}

const STEP_MS = { "5m": 300_000, "1h": 3600_000, "1d": 86400_000 } as const

/** The samples as chart points, with an empty point in every hole longer than one step, so the
 *  line breaks there instead of joining across a time the endpoint could not be read */
function withGaps<S extends Sample>(samples: S[], keys: string[], resolution: UsageResolution, value: (s: S, key: string) => number | null): Point[] {
  const step = STEP_MS[resolution]
  const points: Point[] = []
  let prev: number | null = null
  for (const [i, s] of samples.entries()) {
    const t = parseUtc(s.ts).getTime()
    if (prev !== null && t - prev > step * 1.5) {
      points.push({ t: prev + step, ...Object.fromEntries(keys.map((k) => [k, null])) } as Point)
    }
    points.push({ t, _i: i, ...Object.fromEntries(keys.map((k) => [k, value(s, k)])) } as Point)
    prev = t
  }
  return points
}

function LinesTooltip({
  active,
  payload,
  series,
  format,
  resolution,
  extra,
  note,
}: {
  active?: boolean
  payload?: { payload: Point }[]
  series: LineSeries[]
  format: (v: number) => string
  resolution: UsageResolution
  extra?: (i: number) => TooltipRow[]
  note?: (i: number, key: string) => string | null
}) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const when = new Intl.DateTimeFormat("en-GB", { ...tzOption(), ...(resolution !== "1d" ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" }) }).format(p.t)
  return (
    <div className={`${HOVER_CARD_CLASS} ${ABOVE_PLOT_CARD}`}>
      <div className="mb-0.5 text-muted-foreground">{when}</div>
      <div className={HINT_ROWS}>
        {series.map((s) => (
          <div key={s.key} className="contents">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="text-muted-foreground">
              {s.label}
              {p._i != null && note?.(p._i, s.key) && ` · ${note(p._i, s.key)}`}
            </span>
            <span className={HINT_VALUE}>{p[s.key] === null ? "no sample" : format(p[s.key] as number)}</span>
          </div>
        ))}
        {p._i != null &&
          extra?.(p._i).map((r) => (
            <div key={r.label} className="contents">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: r.color ?? "transparent" }} />
              <span className="text-muted-foreground">{r.label}</span>
              <span className={HINT_VALUE}>{r.value}</span>
            </div>
          ))}
      </div>
    </div>
  )
}

/** Lines over time from usage samples; gaps where samples are missing, never interpolated */
export function TimeLines<S extends Sample>({
  samples,
  series,
  resolution,
  value,
  format,
  tick,
  reference,
  yMax,
  height = 140,
  step = false,
  legend = true,
  fill = false,
  extra,
  note,
}: {
  samples: S[]
  series: LineSeries[]
  resolution: UsageResolution
  /** A series' value for a sample, in the unit shown */
  value: (s: S, key: string) => number | null
  /** A value with its unit, as the tooltip shows it: "1.2 GHz", "48 GB", "37%" */
  format: (v: number) => string
  /** The axis tick, compact, its unit in the chart's title; the format above when left out */
  tick?: (v: number) => string
  /** A dashed level, e.g. capacity or 80% */
  reference?: { value: number; label: string }
  yMax?: number
  height?: number
  /** Steps instead of slopes, for counts */
  step?: boolean
  /** The series' own legend; off when the page shares one across charts */
  legend?: boolean
  /** The area under each line filled with its colour, faintly; a faint series stays a dashed line */
  fill?: boolean
  /** More tooltip lines for the sample under the cursor */
  extra?: (s: S) => TooltipRow[]
  /** A short note after a series' line in the tooltip */
  note?: (s: S, key: string) => string | null
}) {
  if (!samples.length) {
    return (
      <p className="flex items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground" style={{ height }}>
        No history yet: samples appear a few minutes after collection starts.
      </p>
    )
  }
  const points = withGaps(samples, series.map((s) => s.key), resolution, value)
  const timeTick = new Intl.DateTimeFormat("en-GB", { ...tzOption(), ...(resolution === "5m" || (resolution === "1h" && points.length < 60) ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" }) })
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={points} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#313244" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(t: number) => timeTick.format(t)}
            tick={{ fontSize: 10, fill: "#a6adc8" }}
            tickLine={false}
            axisLine={{ stroke: "#45475a" }}
            minTickGap={24}
          />
          <YAxis
            width={40}
            domain={[0, yMax ?? "auto"]}
            tickFormatter={(v: number) => (tick ?? format)(v)}
            tick={{ fontSize: 10, fill: "#7f849c" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip content={<LinesTooltip series={series} format={format} resolution={resolution} extra={extra && ((i) => extra(samples[i]))} note={note && ((i, k) => note(samples[i], k))} />} {...ABOVE_PLOT} isAnimationActive={false} />
          {reference && (
            <ReferenceLine
              y={reference.value}
              stroke="#7f849c"
              strokeDasharray="4 3"
              label={{ value: reference.label, position: "insideTopRight", fontSize: 10, fill: "#a6adc8" }}
            />
          )}
          {series.map((s) =>
            fill && !s.faint ? (
              <Area
                key={s.key}
                dataKey={s.key}
                stroke={s.color}
                fill={s.color}
                fillOpacity={0.25}
                type={step ? "stepAfter" : "linear"}
                strokeWidth={2}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : (
            <Line
              key={s.key}
              dataKey={s.key}
              stroke={s.color}
              type={step ? "stepAfter" : "linear"}
              strokeWidth={s.faint ? 1 : 2}
              strokeDasharray={s.faint ? "3 3" : undefined}
              strokeOpacity={s.dim ? 0.15 : s.faint ? 0.7 : 1}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
      {legend && series.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 rounded" style={s.faint ? { borderTop: `1px dashed ${s.color}` } : { backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
