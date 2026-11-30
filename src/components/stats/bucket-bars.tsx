import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { HINT_ROWS, HINT_VALUE, HOVER_CARD_CLASS, ROW_TOTAL } from "@/lib/hover"

export interface BarSeries {
  key: string
  label: string
  color: string
}

export interface BarRow {
  /** Axis label */
  tick: string
  /** Tooltip title */
  label: string
  [key: string]: string | number
}

function BarsTooltip({ active, payload, series, stacked }: { active?: boolean; payload?: { payload: BarRow }[]; series: BarSeries[]; stacked?: boolean }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={HOVER_CARD_CLASS}>
      <div className="mb-0.5 text-muted-foreground">{row.label}</div>
      <div className={HINT_ROWS}>
        {[...(stacked ? [...series].reverse() : series)].map((s) => (
          <div key={s.key} className="contents">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="text-muted-foreground">{s.label}</span>
            <span className={HINT_VALUE}>{row[s.key] ?? 0}</span>
          </div>
        ))}
        {stacked && series.length > 1 && (
          <>
            <span className={ROW_TOTAL} />
            <span className={`${ROW_TOTAL} text-muted-foreground`}>total</span>
            <span className={`${ROW_TOTAL} ${HINT_VALUE}`}>{series.reduce((a, s) => a + Number(row[s.key] ?? 0), 0)}</span>
          </>
        )}
      </div>
    </div>
  )
}

/** Bars per bucket, side by side or stacked, with a legend when there is more than one series */
export function BucketBars({
  rows,
  series,
  stacked = false,
  height = 180,
  fill = false,
  valueLabels = false,
}: {
  rows: BarRow[]
  series: BarSeries[]
  stacked?: boolean
  /** The chart's height, or its minimum when it fills its panel */
  height?: number
  /** Grow to the panel's height (a panel beside a taller one) */
  fill?: boolean
  /** Each bar's value above it, and no y axis */
  valueLabels?: boolean
}) {
  return (
    <div className={fill ? "flex h-full flex-1 flex-col" : undefined}>
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div className={fill ? "min-h-0 flex-1" : undefined} style={{ minHeight: height, height: fill ? undefined : height }}>
      <ResponsiveContainer width="100%" height="100%" minHeight={height}>
        <BarChart data={rows} margin={{ left: 0, right: 4, top: 4, bottom: 0 }} barCategoryGap={rows.length > 20 ? 1 : "20%"}>
          <XAxis
            dataKey="tick"
            tick={{ fontSize: 10, fill: "#a6adc8" }}
            tickLine={false}
            axisLine={{ stroke: "#45475a" }}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis width={valueLabels ? 0 : 28} hide={valueLabels} allowDecimals={false} domain={valueLabels ? [0, (m: number) => Math.ceil(m * 1.15) + 1] : undefined} tick={{ fontSize: 10, fill: "#7f849c" }} tickLine={false} axisLine={false} />
          <Tooltip content={<BarsTooltip series={series} stacked={stacked} />} cursor={{ fill: "#585b7033" }} isAnimationActive={false} />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              fill={s.color}
              fillOpacity={0.9}
              stackId={stacked ? "all" : undefined}
              radius={!stacked || i === series.length - 1 ? [3, 3, 0, 0] : 0}
              isAnimationActive={false}
              label={valueLabels ? { position: "top", fontSize: 11, fill: "#a6adc8" } : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      </div>
    </div>
  )
}
