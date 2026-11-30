import type { ReactNode } from "react"
import { StatHint } from "@/components/stats/stat-hint"

export interface RankItem {
  key: string
  label: ReactNode
  value: number
  /** The hover card: what is behind the bar */
  title?: ReactNode
}

/** A short ranking: label, a bar scaled to the first item, the value; each row has a hover card */
export function RankBars({ items, color = "#89b4fa", empty = "Nothing yet", inline = false }: { items: RankItem[]; color?: string; empty?: string; inline?: boolean }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">{empty}</p>
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className={inline ? "space-y-3" : "space-y-1.5"}>
      {items.map((item) => {
        const row = inline ? (
          // one line: label, a bar on a track, the value
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_2rem] items-center gap-x-3 text-[13px]">
            <div className="truncate">{item.label}</div>
            <div className="h-1.5 rounded-full bg-[#45475a]">
              <div className="h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, backgroundColor: color }} />
            </div>
            <span className="text-right tabular-nums text-[#a6adc8]">{item.value}</span>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-2 text-xs">
            <div className="min-w-0">
              <div className="truncate">{item.label}</div>
              <div className="mt-0.5 h-1.5 rounded-r-sm" style={{ width: `${(item.value / max) * 100}%`, backgroundColor: color }} />
            </div>
            <span className="self-start text-right tabular-nums text-muted-foreground">{item.value}</span>
          </div>
        )
        return item.title ? (
          <StatHint key={item.key} hint={typeof item.title === "string" ? <span className="whitespace-pre-line">{item.title}</span> : item.title} className="block">
            {row}
          </StatHint>
        ) : (
          <div key={item.key}>{row}</div>
        )
      })}
    </div>
  )
}
