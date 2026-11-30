import { useEffect, useState } from "react"
import { Activity, Cpu, HardDrive, MemoryStick, Puzzle } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import type { Zpod, ZpodEvent, ZpodUsage } from "@/types"
import { formatGb, parseUtc } from "@/lib/stats"
import { cn } from "@/lib/utils"

const BLUE = "#89b4fa"
const TEAL = "#94e2d5"
const PEACH = "#fab387"
const GREEN = "#a6e3a1"

function ago(ts: string, now: number): string {
  const s = Math.max(0, (now - parseUtc(ts).getTime()) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

function Cell({ icon: Icon, color, label, children, onClick, title }: {
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>
  color: string
  label: string
  children: React.ReactNode
  onClick?: () => void
  title?: string
}) {
  const body = (
    <>
      <Icon className="h-4 w-4 shrink-0" style={{ color }} />
      <span className="min-w-0">
        <span className="block text-[11px] text-muted-foreground">{label}</span>
        <span className="block truncate text-sm font-semibold tabular-nums">{children}</span>
      </span>
    </>
  )
  const cls = "flex min-w-0 items-center gap-2.5 rounded-lg border bg-card px-3 py-2"
  return onClick ? (
    <button type="button" onClick={onClick} data-hint={title} className={cn(cls, "text-left transition-colors hover:border-primary/50")}>
      {body}
    </button>
  ) : (
    <div className={cls} data-hint={title}>
      {body}
    </div>
  )
}

/**
 * The Overview tab's at-a-glance strip: components, what the zPod was given (the stored usage
 * sample, no vCenter read) and its last operation or action, linking to the Activity tab.
 */
export function ZpodGlance({ zpod, onOpenActivity }: { zpod: Zpod; onOpenActivity: () => void }) {
  const { fetchZpodUsage, fetchZpodEvents } = useApi()
  const [usage, setUsage] = useState<ZpodUsage | null>(null)
  const [last, setLast] = useState<{ event: ZpodEvent | null; at: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchZpodUsage(zpod.id)
      .then((u) => !cancelled && setUsage(u))
      .catch(() => {})
    // The newest operation and the newest action; steps are left out
    Promise.all([fetchZpodEvents(zpod.id, { kind: "operation", limit: 1 }), fetchZpodEvents(zpod.id, { kind: "action", limit: 1 })])
      .then(([ops, acts]) => {
        if (cancelled) return
        const newest = [...ops, ...acts].sort((a, b) => b.id - a.id)[0] ?? null
        setLast({ event: newest, at: Date.now() })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchZpodUsage, fetchZpodEvents, zpod.id])

  const comps = zpod.components ?? []
  const active = comps.filter((c) => c.status === "ACTIVE").length
  const sampled = usage?.collecting && usage.vms.length > 0

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Cell icon={Puzzle} color={GREEN} label="Components">
        {comps.length}
        <span className="font-normal text-muted-foreground"> · {active} active</span>
      </Cell>
      <Cell icon={Cpu} color={BLUE} label="vCPU allocated" title="Powered-on VMs, from the last usage sample">
        {sampled ? usage.vcpu : "—"}
      </Cell>
      <Cell icon={MemoryStick} color={TEAL} label="Memory allocated" title="Powered-on VMs, from the last usage sample">
        {sampled ? formatGb(usage.vmem_mb / 1024) : "—"}
      </Cell>
      <Cell icon={HardDrive} color={PEACH} label="Storage" title="Used of provisioned, from the last usage sample">
        {sampled ? (
          <>
            {formatGb(usage.committed_gb)}<span className="font-normal text-muted-foreground"> of {formatGb(usage.provisioned_gb)}</span>
          </>
        ) : (
          "—"
        )}
      </Cell>
      <Cell icon={Activity} color="#cba6f7" label="Last activity" onClick={onOpenActivity} title={last?.event?.message ?? "Open the Activity tab"}>
        {!last ? (
          "…"
        ) : last.event ? (
          <>
            <span className="font-mono text-xs">{last.event.action}</span>
            <span className="font-normal text-muted-foreground"> · {ago(last.event.started_at, last.at)}</span>
          </>
        ) : (
          <span className="font-normal text-muted-foreground">none yet</span>
        )}
      </Cell>
    </div>
  )
}
