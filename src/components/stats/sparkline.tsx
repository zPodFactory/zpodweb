import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export interface SparkSeries {
  label: string
  values: number[]
  /** Line color; the first series also gets a faint area under it */
  color: string
}

interface SparklineProps {
  series: SparkSeries[]
  /** One label per point, shown in the hover tooltip (the bucket's day or month) */
  labels: string[]
  height?: number
  className?: string
}

const PAD_X = 3
const PAD_Y = 4

/**
 * A small line chart sized to its container: no axes, a crosshair and a tooltip on hover.
 * Several series share one y scale (they are always the same unit), starting at 0.
 */
export function Sparkline({ series, labels, height = 36, className }: SparklineProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const n = Math.max(0, ...series.map((s) => s.values.length))
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const x = (i: number) => (n <= 1 ? width / 2 : PAD_X + (i * (width - 2 * PAD_X)) / (n - 1))
  const y = (v: number) => height - PAD_Y - (v / max) * (height - 2 * PAD_Y)

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (n === 0 || width === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - rect.left - PAD_X) / (width - 2 * PAD_X)) * (n - 1))
    setHover(Math.min(n - 1, Math.max(0, i)))
  }

  return (
    <div
      ref={ref}
      className={cn("relative w-full touch-none", className)}
      style={{ height }}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
    >
      {width > 0 && n > 0 && (
        <svg width={width} height={height} className="block overflow-visible" aria-hidden="true">
          <line x1={0} x2={width} y1={height - PAD_Y} y2={height - PAD_Y} stroke="#45475a" strokeWidth={1} />
          {series.map((s, si) => {
            const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
            return (
              <g key={s.label}>
                {si === 0 && (
                  <polygon
                    points={`${x(0)},${height - PAD_Y} ${pts.join(" ")} ${x(s.values.length - 1)},${height - PAD_Y}`}
                    fill={s.color}
                    opacity={0.12}
                  />
                )}
                <polyline
                  points={pts.join(" ")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            )
          })}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={height} stroke="#7f849c" strokeWidth={1} strokeDasharray="2 2" />
              {series.map((s) => (
                <circle key={s.label} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={3.5} fill={s.color} stroke="#181825" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute bottom-full z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[10px] border border-[#45475a] bg-[#11111b] px-2.5 py-1.5 text-xs shadow-lg shadow-black/30"
          style={{ left: Math.min(Math.max(x(hover), 60), width - 60) }}
        >
          <div className="mb-0.5 text-muted-foreground">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.label} className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
              <span className="text-muted-foreground">{s.label}</span>
              <span className="ml-auto pl-2 tabular-nums font-medium">{s.values[hover] ?? 0}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
