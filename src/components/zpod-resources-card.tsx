import { useCallback, useEffect, useState, type ReactNode } from "react"
import axios from "axios"
import { toast } from "sonner"
import { AreaChart as AreaChartIcon, Cpu, Info, Loader2, RefreshCw } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import type { StatsRange, Zpod, ZpodUsage, ZpodUsageHistory, ZpodUsageVm } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { RangeToggle } from "@/components/stats/range-toggle"
import { TimeLines } from "@/components/stats/time-lines"
import { Meter } from "@/components/stats/meter"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { MemoryBreakdown } from "@/components/stats/memory-breakdown"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { reclaimedMb } from "@/lib/memory"
import { formatGb, gbParts, gbTick, loadUsageRange, parseUtc, resolutionLabel, saveUsageRange, USAGE_RANGES } from "@/lib/stats"
import { cn, tzOption } from "@/lib/utils"

const BLUE = "#89b4fa"
const TEAL = "#94e2d5"
const MAUVE = "#cba6f7"
const PEACH = "#fab387"

/** The engine samples every 5 minutes */
const REFRESH_SECONDS = 60

const gb = (mb: number) => (mb / 1024).toFixed(mb >= 10 * 1024 ? 0 : 1)
const ghz = (mhz: number) => (mhz / 1000).toFixed(1)

type Sizing = { kind: "recorded" } | { kind: "drift"; text: string } | { kind: "nested" } | { kind: "unknown" }

/** The VM against the sizing recorded at deploy for its component (the deployer names an L1 VM
 *  after the component's fqdn): a difference means it was resized in vCenter since */
function sizing(vm: ZpodUsageVm, zpod: Zpod): Sizing {
  const comp = (zpod.components ?? []).find((c) => c.fqdn === vm.name)
  // A vcsa installs itself on a nested ESXi: no sizing of its own, by design
  if (comp?.component.component_name === "vcsa") return { kind: "nested" }
  if (!comp || comp.vcpu == null || comp.vmem == null) return { kind: "unknown" }
  const diffs: string[] = []
  if (comp.vcpu !== vm.vcpu) diffs.push(`${comp.vcpu} → ${vm.vcpu} vCPU`)
  const vmemGb = vm.vmem_mb / 1024
  if (Math.abs(comp.vmem - vmemGb) >= 0.5) diffs.push(`${comp.vmem} → ${Math.round(vmemGb)} GB`)
  return diffs.length ? { kind: "drift", text: diffs.join(", ") } : { kind: "recorded" }
}

type Mem = { vmem_mb: number; mem_host_mb: number; mem_guest_mb: number; reclaimed_mb: number }

const memOf = (v: ZpodUsageVm): Mem => ({ vmem_mb: v.vmem_mb, mem_host_mb: v.mem_host_mb, mem_guest_mb: v.mem_guest_mb, reclaimed_mb: reclaimedMb(v) })

type Cpu = { used: number; demand: number | null; max: number | null; vcpu: number }

const cpuOf = (v: ZpodUsageVm): Cpu => ({ used: v.cpu_used_mhz, demand: v.cpu_demand_mhz ?? null, max: v.cpu_max_mhz ?? null, vcpu: v.vcpu })

/** CPU used against the VM's ceiling, demand above it faint (waiting for a CPU); the plain
 *  figure when the API sends no ceiling */
function CpuCell({ c, title }: { c: Cpu; title: string }) {
  const fmt = (mhz: number) => (mhz < 1000 ? `${Math.round(mhz)} MHz` : `${(mhz / 1000).toFixed(1)} GHz`)
  if (!c.max) return <span>{(c.used / 1000).toFixed(1)}</span>
  const waiting = c.demand != null ? Math.max(0, c.demand - c.used) : 0
  return (
    <StatHint
      className="inline-flex items-center justify-end gap-2"
      hint={
        <HintCard
          title={title}
          rows={[
            { label: "used", value: fmt(c.used), color: MAUVE },
            // demand counts the time spent waiting for a CPU, so it can pass the ceiling
            ...(c.demand != null
              ? [{ label: c.demand > c.max ? "demand, above the ceiling" : "demand", value: fmt(c.demand), color: c.demand > c.max ? "#fab387" : waiting > 0 ? `${MAUVE}66` : undefined }]
              : []),
            { label: `ceiling, ${c.vcpu} vCPU`, value: fmt(c.max), color: "#45475a" },
            { label: "of the ceiling used", value: `${Math.round((c.used / c.max) * 100)}%` },
          ]}
        />
      }
    >
      <span className="flex h-1.5 w-[6.5rem] overflow-hidden rounded-full bg-[#45475a]">
        <span style={{ width: `${Math.min(100, (c.used / c.max) * 100)}%`, backgroundColor: MAUVE }} />
        <span style={{ width: `${Math.min(100, (waiting / c.max) * 100)}%`, backgroundColor: `${MAUVE}66` }} />
      </span>
      <span className="w-10 text-right">{(c.used / 1000).toFixed(1)}</span>
    </StatHint>
  )
}

/** Host memory against the allocation: active, then consumed but idle; its figures in the hover card */
function MemoryCell({ m, title }: { m: Mem; title: string }) {
  const of = m.vmem_mb || 1
  const g = (mb: number) => formatGb(mb / 1024)
  return (
    <StatHint
      className="inline-flex items-center justify-end gap-2"
      hint={
        <HintCard
          title={title}
          rows={[
            { label: "allocated", value: g(m.vmem_mb), color: "#45475a" },
            { label: "consumed on the host", value: g(m.mem_host_mb), color: "#4f6f6c" },
            { label: "active in the guest", value: g(m.mem_guest_mb), color: TEAL },
            { label: "reclaimed (balloon, compressed, swapped)", value: g(m.reclaimed_mb), color: m.reclaimed_mb >= 50 ? "#fab387" : undefined },
          ]}
        />
      }
    >
      <span className="flex h-1.5 w-[6.5rem] overflow-hidden rounded-full bg-[#45475a]">
        <span style={{ width: `${(Math.min(m.mem_guest_mb, m.mem_host_mb) / of) * 100}%`, backgroundColor: TEAL }} />
        <span style={{ width: `${(Math.max(0, m.mem_host_mb - m.mem_guest_mb) / of) * 100}%`, backgroundColor: "#4f6f6c" }} />
      </span>
      <span className={cn("w-10 text-right", m.reclaimed_mb >= 50 && "text-[#fab387]")}>{gb(m.mem_host_mb)}</span>
    </StatHint>
  )
}

const sparkTime = () => new Intl.DateTimeFormat("en-GB", { ...tzOption(), hour: "2-digit", minute: "2-digit" })

/** One thin bar per 5-minute sample, against the highest in the window; the value in each bar's hover */
function CpuBars({ samples, color }: { samples: ZpodUsageHistory["samples"]; color: string }) {
  const max = Math.max(1, ...samples.map((x) => x.cpu_used_mhz))
  return (
    <div className="flex h-7 items-end gap-px" aria-label="CPU used, last 3 hours">
      {samples.map((x) => (
        <span
          key={x.ts}
          className="min-w-0 flex-1 rounded-t-[1px] opacity-70 hover:opacity-100"
          style={{ height: `${Math.max(4, (x.cpu_used_mhz / max) * 100)}%`, backgroundColor: color }}
          data-hint={`${sparkTime().format(parseUtc(x.ts))} · ${x.cpu_used_mhz < 1000 ? `${Math.round(x.cpu_used_mhz)} MHz` : `${ghz(x.cpu_used_mhz)} GHz`}`}
        />
      ))}
    </div>
  )
}

/** A resource figure in its chart color, with a bar against its capacity when it has one */
function Kpi({
  label,
  color,
  value,
  unit,
  caption,
  bar,
  hint,
  children,
}: {
  label: string
  color: string
  value: string | number
  unit?: string
  caption: string
  bar?: { value: number; of: number; title: string; hint?: ReactNode }
  /** A hover card on the figure itself, for a tile without a bar */
  hint?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-[#1e1e2e] p-4">
      <p className="text-xs uppercase tracking-[0.08em] text-[#a6adc8]">{label}</p>
      {(() => {
        const figure = (
          <p className="text-[28px] font-semibold tabular-nums leading-none" style={{ color }}>
            {value}
            {unit && <span className="ml-1 text-base font-semibold text-muted-foreground">{unit}</span>}
          </p>
        )
        return hint ? (
          <StatHint hint={hint} className="self-start">
            {figure}
          </StatHint>
        ) : (
          figure
        )
      })()}
      {bar && <Meter value={bar.value} of={bar.of} color={color} title={bar.title} hint={bar.hint} />}
      {children}
      {/* pinned to the tile's foot, so the captions line up across the row */}
      <p className="mt-auto text-xs text-muted-foreground">{caption}</p>
    </div>
  )
}

/**
 * One square per vCPU, wrapping across the tile so it takes as few rows as fit; each VM's vCPUs
 * together, powered-off ones greyed since the number leaves them out. Past 64 vCPUs a square
 * stands for 2 or 4, so the tile stays short.
 */
function VcpuGrid({ vms, color }: { vms: ZpodUsageVm[]; color: string }) {
  const total = vms.reduce((a, v) => a + v.vcpu, 0)
  if (!total) return null
  const scale = total <= 64 ? 1 : total <= 128 ? 2 : 4
  const ordered = [...vms].sort((a, b) => (a.power_state === b.power_state ? b.vcpu - a.vcpu : a.power_state === "on" ? -1 : 1))
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-[3px]">
        {ordered.flatMap((vm) =>
          Array.from({ length: Math.ceil(vm.vcpu / scale) }, (_, i) => (
            <span
              key={`${vm.vm_moref}:${i}`}
              className="h-2.5 w-2.5 rounded-[2px]"
              style={{ backgroundColor: vm.power_state === "on" ? color : "#313244" }}
            />
          )),
        )}
      </div>
      {scale > 1 && <p className="text-[10px] text-muted-foreground">a square = {scale} vCPU</p>}
    </div>
  )
}

/** The zPod's VMs as vCenter sees them (L1 only: nested VMs run inside the ESXi VMs), and their use over time */
export function ZpodResourcesCard({ zpod }: { zpod: Zpod }) {
  const { fetchZpodUsage, fetchZpodUsageHistory } = useApi()
  const [usage, setUsage] = useState<ZpodUsage | null>(null)
  const [error, setError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [range, setRange] = useState<StatsRange>(loadUsageRange)
  const [history, setHistory] = useState<ZpodUsageHistory | null>(null)
  // the CPU tile's sparkline: 5-minute samples, whatever range History shows
  const [recent, setRecent] = useState<ZpodUsageHistory | null>(null)

  const load = useCallback(() => {
    fetchZpodUsage(zpod.id)
      .then((u) => {
        setUsage(u)
        setError(false)
      })
      .catch(() => setError(true))
    fetchZpodUsageHistory(zpod.id, "24h")
      .then(setRecent)
      .catch(() => {})
  }, [fetchZpodUsage, fetchZpodUsageHistory, zpod.id])

  useEffect(() => {
    let cancelled = false
    fetchZpodUsage(zpod.id)
      .then((u) => !cancelled && setUsage(u))
      .catch(() => !cancelled && setError(true))
    fetchZpodUsageHistory(zpod.id, "24h")
      .then((h) => !cancelled && setRecent(h))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchZpodUsage, fetchZpodUsageHistory, zpod.id])
  usePolling(load, REFRESH_SECONDS)

  useEffect(() => {
    let cancelled = false
    fetchZpodUsageHistory(zpod.id, range)
      .then((h) => !cancelled && setHistory(h))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchZpodUsageHistory, zpod.id, range])

  const refresh = async () => {
    setRefreshing(true)
    try {
      setUsage(await fetchZpodUsage(zpod.id, true))
      setError(false)
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 429) toast.info("Refreshed less than 30 s ago: try again in a moment")
      else toast.error("Could not read the zPod from vCenter")
    } finally {
      setRefreshing(false)
    }
  }

  const vms = usage?.vms ?? []
  // Components with no L1 VM: deployed nested, inside an ESXi
  const vmNames = new Set(vms.map((v) => v.name))
  const nested = (zpod.components ?? []).filter((c) => c.fqdn && !vmNames.has(c.fqdn))
  const on = vms.filter((v) => v.power_state === "on")
  const nics = on.reduce((a, v) => a + v.vnics, 0)
  const readAt = usage?.updated_at
    ? new Intl.DateTimeFormat("en-GB", { ...tzOption(), hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(parseUtc(usage.updated_at))
    : null
  const current = history?.range === range ? history : null
  // the last 3 hours, counted back from the newest sample
  const lastTs = recent?.samples.length ? parseUtc(recent.samples[recent.samples.length - 1].ts).getTime() : 0
  const spark = (recent?.samples ?? []).filter((x) => parseUtc(x.ts).getTime() > lastTs - 3 * 3600_000)
  // The CPU peak over the range shown below: the highest 5-minute sample, or for hourly and daily
  // rows (averages, which hide it) the highest per-period demand peak
  const rolled = current ? current.resolution !== "5m" : false
  const peakSample = current?.samples.length
    ? current.samples.reduce((best, x) =>
        (rolled ? x.cpu_demand_max_mhz : x.cpu_used_mhz) > (rolled ? best.cpu_demand_max_mhz : best.cpu_used_mhz) ? x : best,
      )
    : null
  const cpuPeak = peakSample ? (rolled ? peakSample.cpu_demand_max_mhz : peakSample.cpu_used_mhz) : null
  const peakAt = peakSample
    ? new Intl.DateTimeFormat("en-GB", { ...tzOption(), weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(parseUtc(peakSample.ts))
    : null
  const mhz = (v: number) => (v < 1000 ? `${Math.round(v)} MHz` : `${ghz(v)} GHz`)
  const pctOf = (v: number, of: number) => (of ? `${Math.round((v / of) * 100)}%` : "—")

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Cpu className="h-4 w-4" />
            Resources
            {usage && vms.length > 0 && (
              <Badge variant="outline" className="ml-1">
                {vms.length} VMs
              </Badge>
            )}
            {usage && vms.length > 0 && (
              <StatHint
                className="inline-flex text-[#89b4fa] hover:text-[#b4befe]"
                hint={
                  <span className="block space-y-0.5 font-normal">
                    <span className="block">VMs as the endpoint's vCenter sees them; nested VMs run inside the ESXi VMs and are not listed.</span>
                    {nested.length > 0 && (
                      <span className="block">
                        Not visible from the endpoint: <span className="font-mono">{nested.map((c) => c.hostname ?? c.fqdn).join(", ")}</span>
                      </span>
                    )}
                  </span>
                }
              >
                <Info className="h-4 w-4" aria-label="About this list" />
              </StatHint>
            )}
          </CardTitle>
          <div className="flex items-center gap-3">
            {readAt && <span className="text-xs text-muted-foreground">read at {readAt}</span>}
            {usage?.collecting && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={refresh} disabled={refreshing}>
                {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Refresh
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!usage ? (
          error ? (
            <p className="text-sm text-muted-foreground">Could not load the zPod's resources.</p>
          ) : (
            <Skeleton className="h-28" />
          )
        ) : !usage.collecting ? (
          <p className="text-sm text-muted-foreground">Usage collection is off.</p>
        ) : vms.length === 0 ? (
          <p className="text-sm text-muted-foreground">No VMs read yet: they are read within 5 minutes, or now with Refresh.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi label="vCPU allocated" color={BLUE} value={usage.vcpu} unit="vCPU" caption={`${on.length} of ${vms.length} VMs powered on`}>
                <VcpuGrid vms={vms} color={BLUE} />
              </Kpi>
              <Kpi
                label="Memory allocated"
                color={TEAL}
                value={gbParts(usage.vmem_mb / 1024)[0]}
                unit={gbParts(usage.vmem_mb / 1024)[1]}
                caption={`${formatGb(usage.mem_host_mb / 1024)} consumed on the host · ${formatGb(on.reduce((a, v) => a + v.mem_guest_mb, 0) / 1024)} active`}
                bar={{
                  value: usage.mem_host_mb,
                  of: usage.vmem_mb,
                  title: "Host memory consumed / allocated",
                  hint: (
                    <HintCard
                      title="Memory, powered-on VMs"
                      rows={[
                        { label: "allocated", value: formatGb(usage.vmem_mb / 1024) },
                        { label: "consumed on the host", value: formatGb(usage.mem_host_mb / 1024), color: TEAL },
                        { label: "of the allocation consumed", value: pctOf(usage.mem_host_mb, usage.vmem_mb) },
                        { label: "", value: "Per VM: the Host memory column below." },
                      ]}
                    />
                  ),
                }}
              />
              <Kpi
                label="Storage used"
                color={PEACH}
                value={gbParts(usage.committed_gb)[0]}
                unit={gbParts(usage.committed_gb)[1]}
                caption={`of ${formatGb(usage.provisioned_gb)} provisioned · thin`}
                bar={{
                  value: usage.committed_gb,
                  of: usage.provisioned_gb,
                  title: "Committed / provisioned",
                  hint: (
                    <HintCard
                      title={`Storage${usage.committed_gb < usage.provisioned_gb ? " · thin" : ""}`}
                      rows={[
                        { label: "committed (used)", value: formatGb(usage.committed_gb), color: PEACH },
                        { label: "provisioned", value: formatGb(usage.provisioned_gb), color: `${PEACH}55` },
                        { label: "of the provisioned space used", value: pctOf(usage.committed_gb, usage.provisioned_gb) },
                      ]}
                    />
                  ),
                }}
              />
              <Kpi
                label="CPU used"
                color={MAUVE}
                value={ghz(usage.cpu_used_mhz)}
                unit="GHz"
                hint={
                  <HintCard
                    title="CPU used"
                    rows={[
                      { label: "now", value: mhz(usage.cpu_used_mhz), color: MAUVE },
                      ...(cpuPeak !== null && peakAt ? [{ label: `${rolled ? "peak demand" : "peak"}, ${peakAt}`, value: mhz(cpuPeak) }] : []),
                      { label: "powered-on VMs", value: on.length },
                    ]}
                  />
                }
                caption={`across ${on.length} powered-on VM${on.length === 1 ? "" : "s"}${cpuPeak !== null ? ` · peak${rolled ? " demand" : ""} ${ghz(cpuPeak)} GHz in ${range}` : ""}`}
              >
                {/* the last 3 hours, in the tile's colour, kept low so the figure leads */}
                {spark.length > 1 && <CpuBars samples={spark} color={MAUVE} />}
              </Kpi>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-1.5 pr-3 text-left font-medium">VM</th>
                    <th className="px-2 text-right font-medium">vCPU</th>
                    <th className="px-2 text-right font-medium">vMEM GB</th>
                    <th className="px-2 text-right font-medium">NICs</th>
                    <th className="px-2 text-right font-medium">Disks</th>
                    <th className="px-2 text-right font-medium">
                      <span className="inline-flex items-center gap-1">
                        Disk prov. GB
                        <StatHint
                          className="inline-flex text-[#89b4fa] hover:text-[#b4befe]"
                          hint={
                            <span className="block text-left font-normal">
                              <HintCard
                                title="Space on the datastore, not disk size"
                                rows={[
                                  { label: "", value: "Prov. and Committed alike. On vSAN it follows the Storage Policy:" },
                                  { label: "FTT=1, RAID-1 mirroring", value: "×2" },
                                  { label: "FTT=1, RAID-5", value: "×1.33" },
                                  { label: "FTT=2, RAID-6", value: "×1.5" },
                                  { label: "VMFS or NFS", value: "×1" },
                                ]}
                              />
                            </span>
                          }
                        >
                          <Info className="h-3.5 w-3.5" aria-label="About provisioned size" />
                        </StatHint>
                      </span>
                    </th>
                    <th className="px-2 text-right font-medium">Disk committed GB</th>
                    <th className="px-2 text-right font-medium">CPU GHz</th>
                    <th className="pl-2 text-right font-medium">Host memory GB</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-xs">
                  {vms.map((vm) => {
                    // resized in vCenter since the deploy: the vCPU / vMEM cells turn yellow, the change in their hover
                    const s = sizing(vm, zpod)
                    const drift = s.kind === "drift" ? s.text : null
                    return (
                    <tr key={vm.vm_moref} className={cn("border-b border-border/50", vm.power_state === "off" && "text-muted-foreground")}>
                      <td className="py-1.5 pr-3">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={cn("h-1.5 w-1.5 rounded-full", vm.power_state === "on" ? "bg-[#a6e3a1]" : "bg-[#6c7086]")}
                            aria-label={`powered ${vm.power_state}`}
                          />
                          {vm.name}
                        </span>
                      </td>
                      <td className={cn("px-2 text-right tabular-nums", drift && "text-[#f9e2af]")} data-hint={drift ? `Resized since the deploy: ${drift}` : undefined}>{vm.vcpu}</td>
                      <td className={cn("px-2 text-right tabular-nums", drift && "text-[#f9e2af]")} data-hint={drift ? `Resized since the deploy: ${drift}` : undefined}>{gb(vm.vmem_mb)}</td>
                      <td className="px-2 text-right tabular-nums">{vm.vnics}</td>
                      <td className="px-2 text-right tabular-nums">{vm.vdisks}</td>
                      <td className="px-2 text-right tabular-nums">{Math.round(vm.provisioned_gb)}</td>
                      <td className="px-2 text-right tabular-nums">{Math.round(vm.committed_gb)}</td>
                      <td className="px-2 text-right tabular-nums">
                        <CpuCell c={cpuOf(vm)} title={`CPU · ${vm.name.split(".")[0]}${vm.power_state === "off" ? " (off)" : ""}`} />
                      </td>
                      <td className="pl-2 text-right tabular-nums">
                        <MemoryCell m={memOf(vm)} title={`Memory · ${vm.name.split(".")[0]}${vm.power_state === "off" ? " (off)" : ""}`} />
                      </td>
                    </tr>
                    )
                  })}
                  <tr className="font-semibold">
                    <td className="py-1.5 pr-3 font-sans">powered on</td>
                    <td className="px-2 text-right tabular-nums">{usage.vcpu}</td>
                    <td className="px-2 text-right tabular-nums">{gb(usage.vmem_mb)}</td>
                    <td className="px-2 text-right tabular-nums">{nics}</td>
                    <td />
                    <td className="px-2 text-right tabular-nums">{Math.round(usage.provisioned_gb)}</td>
                    <td className="px-2 text-right tabular-nums">{Math.round(usage.committed_gb)}</td>
                    <td className="px-2 text-right tabular-nums">
                      <CpuCell
                        title="CPU · powered on"
                        c={{
                          used: usage.cpu_used_mhz,
                          demand: on.every((v) => v.cpu_demand_mhz != null) ? on.reduce((a, v) => a + (v.cpu_demand_mhz ?? 0), 0) : null,
                          max: on.length && on.every((v) => v.cpu_max_mhz) ? on.reduce((a, v) => a + (v.cpu_max_mhz ?? 0), 0) : null,
                          vcpu: usage.vcpu,
                        }}
                      />
                    </td>
                    <td className="pl-2 text-right tabular-nums">
                      <MemoryCell
                        title="Memory · powered on"
                        m={{
                          vmem_mb: usage.vmem_mb,
                          mem_host_mb: usage.mem_host_mb,
                          mem_guest_mb: on.reduce((a, v) => a + v.mem_guest_mb, 0),
                          reclaimed_mb: on.reduce((a, v) => a + reclaimedMb(v), 0),
                        }}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
        {usage?.collecting && (
          <>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-muted-foreground">History{current ? ` · ${resolutionLabel(current.resolution)}` : ""}</span>
              <div className="h-px flex-1 bg-border" />
              <RangeToggle
                ranges={USAGE_RANGES}
                value={range}
                onChange={(r) => {
                  setRange(r)
                  saveUsageRange(r)
                }}
              />
            </div>
            {!current ? (
              <Skeleton className="h-40" />
            ) : (
              <div className="grid gap-3 lg:grid-cols-3">
                <div className="rounded-lg bg-[#1e1e2e] p-3.5">
                  <div className="mb-2 flex items-baseline gap-2 text-xs">
                    <span className="text-sm font-semibold">CPU</span>
                    <span className="text-muted-foreground">GHz</span>
                  </div>
                  <TimeLines
                    samples={current.samples}
                    resolution={current.resolution}
                    series={[
                      { key: "used", label: "used", color: MAUVE },
                      { key: "demand", label: "demand", color: MAUVE, faint: true },
                    ]}
                    value={(s, k) => (k === "used" ? s.cpu_used_mhz : s.cpu_demand_mhz) / 1000}
                    format={(v) => (v < 1 ? `${Math.round(v * 1000)} MHz` : `${v.toFixed(1)} GHz`)}
                    tick={(v) => v.toFixed(1)}
                  />
                </div>
                <div className="rounded-lg bg-[#1e1e2e] p-3.5">
                  <div className="mb-2 flex items-baseline gap-2 text-xs">
                    <span className="text-sm font-semibold">Host memory consumed</span>
                    <span className="text-muted-foreground">GB</span>
                    <HoverCard openDelay={200}>
                      <HoverCardTrigger asChild>
                        <button type="button" className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-accent/40">
                          <AreaChartIcon className="h-3.5 w-3.5" />
                          Breakdown
                        </button>
                      </HoverCardTrigger>
                      <HoverCardContent side="top" align="end" className="p-3">
                        <MemoryBreakdown samples={current.samples} resolution={current.resolution} />
                      </HoverCardContent>
                    </HoverCard>
                  </div>
                  <TimeLines
                    samples={current.samples}
                    resolution={current.resolution}
                    series={[{ key: "host", label: "consumed", color: TEAL }]}
                    value={(s) => s.mem_host_mb / 1024}
                    extra={(s) => [
                      { label: "active", value: formatGb(s.mem_guest_mb / 1024) },
                      ...(reclaimedMb(s) > 0 ? [{ label: "reclaimed (balloon, compressed, swapped)", value: formatGb(reclaimedMb(s) / 1024), color: "#fab387" }] : []),
                      { label: "allocated", value: formatGb(s.vmem_mb / 1024) },
                    ]}
                    format={formatGb}
                    tick={gbTick}
                    reference={usage.vmem_mb ? { value: usage.vmem_mb / 1024, label: "allocated" } : undefined}
                  />
                </div>
                <div className="rounded-lg bg-[#1e1e2e] p-3.5">
                  <div className="mb-2 flex items-baseline gap-2 text-xs">
                    <span className="text-sm font-semibold">Storage</span>
                    <span className="text-muted-foreground">GB</span>
                  </div>
                  <TimeLines
                    samples={current.samples}
                    resolution={current.resolution}
                    series={[
                      { key: "used", label: "used", color: PEACH },
                      { key: "provisioned", label: "provisioned", color: PEACH, faint: true },
                    ]}
                    value={(s, k) => (k === "used" ? s.disk_committed_gb : s.disk_provisioned_gb)}
                    format={formatGb}
                    tick={gbTick}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
