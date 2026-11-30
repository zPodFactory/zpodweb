import { cn } from "@/lib/utils"

/** One row's piece of a vertical tree trunk: a line through a junction dot. The line stops
 *  above the dot on the first row and below it on the last. Its row must be a flex row;
 *  the trunk stretches to the row's height so the rows join into one line. */
export function TreeTrunk({ first = false, last = false }: { first?: boolean; last?: boolean }) {
  return (
    <div aria-hidden className="flex w-0.5 shrink-0 flex-col items-center self-stretch">
      <div className={cn("w-full flex-1", !first && "bg-zinc-600/60")} />
      <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-zinc-400" />
      <div className={cn("w-full flex-1", !last && "bg-zinc-600/60")} />
    </div>
  )
}

/** The short line from a trunk's dot to the row's content. */
export function TreeConnector({ className }: { className?: string }) {
  return <span aria-hidden className={cn("w-3.5 shrink-0 border-t border-zinc-500/70", className)} />
}

/** A hover card listing as a tree: a title, then one trunk row per item, its value at the right. */
export function HintTree({ title, items }: { title: string; items: { key?: string; label: React.ReactNode; value?: React.ReactNode; color?: string }[] }) {
  return (
    <div>
      <div className="mb-1 font-medium text-foreground">{title}</div>
      <div className="pl-1">
        {items.map((it, i) => (
          <div key={it.key ?? i} className="flex min-h-[22px] items-center">
            <TreeTrunk first={i === 0} last={i === items.length - 1} />
            <TreeConnector />
            {it.color && <span className="ml-1.5 h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: it.color }} />}
            <span className="ml-1.5 font-mono text-xs text-foreground">{it.label}</span>
            {it.value !== undefined && <span className="ml-auto pl-4 font-medium tabular-nums text-foreground">{it.value}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
