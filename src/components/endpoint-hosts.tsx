import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ABOVE_PLOT, ABOVE_PLOT_CARD, HINT_ROWS, HINT_VALUE, HOVER_CARD_CLASS, ROW_TOTAL } from "@/lib/hover"
import { AlertTriangle, Info, Server } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import type { EndpointHost, EndpointHostSample, EndpointHosts, EndpointHostsHistory, StatsRange } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SortableHead } from "@/components/sortable-head"
import { Meter } from "@/components/stats/meter"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { LEVEL_COLOR, cpuLevel, diskLevel, drsLabel, formatPct, memLatencyLevel, type Level } from "@/lib/contention"
import { formatGb, gbTick, parseUtc, resolutionLabel } from "@/lib/stats"
import { TimeLines, type LineSeries } from "@/components/stats/time-lines"
import { Skeleton } from "@/components/ui/skeleton"
import { cn, tzOption } from "@/lib/utils"

const BLUE = "#89b4fa"
const TEAL = "#94e2d5"
const YELLOW = "#f9e2af"

/** The hosts are read at each collect, every 5 minutes */
const REFRESH_SECONDS = 60

const gbOfMb = (mb: number | null) => (mb == null ? "—" : formatGb(mb / 1024))

function Status({ h }: { h: EndpointHost }) {
  if (h.maintenance) return <Badge variant="outline" className="border-[#f9e2af]/50 text-[#f9e2af]">maintenance</Badge>
  if (h.connection !== "connected") return <Badge variant="outline" className="border-[#f38ba8]/50 text-[#f38ba8]">{h.connection}</Badge>
  return <Badge variant="outline" className="border-[#a6e3a1]/50 text-[#a6e3a1]">connected</Badge>
}

/** A contention figure colored by its threshold, quiet when fine */
function Leveled({ text, level }: { text: string; level: Level | null }) {
  const bad = level && level !== "fine"
  return (
    <span className={cn("inline-flex items-center justify-end gap-1 tabular-nums", bad && "font-semibold")} style={bad ? { color: LEVEL_COLOR[level] } : undefined}>
      {bad && <AlertTriangle className="h-3 w-3" />}
      {text}
    </span>
  )
}

function hostHint(h: EndpointHost) {
  return (
    <HintCard
      title={<span className="font-mono">{h.name}</span>}
      rows={[
        { label: `CPU used of ${(h.cpu_capacity_mhz / 1000).toFixed(0)} GHz`, value: `${(h.cpu_used_mhz / 1000).toFixed(1)} GHz · ${h.cpu_pct.toFixed(0)}%`, color: BLUE },
        { label: `memory consumed of ${gbOfMb(h.mem_capacity_mb)}`, value: `${gbOfMb(h.mem_consumed_mb)} · ${h.mem_pct.toFixed(0)}%`, color: TEAL },
        { label: "powered-on VMs", value: h.vms_on ?? "—" },
        { label: "vCPU · vRAM given to VMs", value: `${h.vcpu_alloc ?? "—"} · ${gbOfMb(h.vram_alloc_mb)}` },
        { label: "saved by TPS", value: gbOfMb(h.mem_tps_saved_mb) },
        { label: "ballooned · swapped · compressed", value: `${gbOfMb(h.mem_balloon_mb)} · ${gbOfMb(h.mem_swapped_mb)} · ${gbOfMb(h.mem_compressed_mb)}` },
        { label: "CPU ready · CPU latency", value: `${formatPct(h.cpu_ready_pct)} · ${formatPct(h.cpu_latency_pct)}` },
        { label: "memory latency", value: formatPct(h.mem_latency_pct) },
        { label: "worst disk latency", value: h.disk_latency_max_ms == null ? "—" : `${Math.round(h.disk_latency_max_ms)} ms` },
      ]}
    />
  )
}

/** The balance line: DRS and how far apart the hosts in service are, flagged when nothing balances them */
function Balance({ d }: { d: EndpointHosts }) {
  const b = d.balance
  const cpu = b?.cpu_pct_spread ?? null
  const mem = b?.mem_pct_spread ?? null
  const worst = Math.max(cpu ?? 0, mem ?? 0)
  // Only fully automated DRS moves running VMs to balance the load
  const balancing = d.drs_enabled === true && d.drs_behavior === "fullyAutomated"
  const warn = !balancing && worst > 20
  const note = balancing && worst > 30
  const inService = d.hosts.filter((h) => h.connection === "connected" && !h.maintenance)
  const vms = inService.flatMap((h) => (h.vms_on == null ? [] : [h.vms_on]))
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2.5 py-1.5 text-xs",
        warn ? "border border-[#f9e2af]/40 bg-[#f9e2af]/5 text-[#f9e2af]" : "text-muted-foreground",
      )}
    >
      {warn ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : note ? <Info className="h-3.5 w-3.5 shrink-0 text-[#89b4fa]" /> : null}
      <span>
        DRS <span className={cn("font-medium", !warn && "text-foreground")}>{drsLabel(d.drs_enabled, d.drs_behavior)}</span>
      </span>
      {cpu != null && <span>· CPU spread {Math.round(cpu)} pts</span>}
      {mem != null && <span>· memory spread {Math.round(mem)} pts</span>}
      {vms.length > 1 && (
        <span>
          · VMs {Math.min(...vms)}–{Math.max(...vms)}
        </span>
      )}
      {warn && <span>: the hosts are out of balance and DRS does not move VMs to even them out.</span>}
      {note && <span>: DRS is automated, yet the hosts are still more than 30 points apart.</span>}
    </div>
  )
}

/**
 * Each host of the endpoint's cluster at the latest collect, superadmins only: cluster totals can
 * hide one host doing all the work. Load against capacity, VMs, TPS and contention per host, with
 * the busiest marked and a balance line on DRS and the spread between the hosts in service.
 */
export function EndpointHostsPanel({ endpointId }: { endpointId: number }) {
  const { fetchEndpointHosts } = useApi()
  // Stamped on arrival, for the "updated N min ago" without reading the clock while rendering
  const [state, setState] = useState<{ d: EndpointHosts; ageMin: number | null } | null>(null)

  const stamp = (d: EndpointHosts) => ({ d, ageMin: d.updated_at ? Math.max(0, Math.round((Date.now() - parseUtc(d.updated_at).getTime()) / 60000)) : null })
  const load = useCallback(() => {
    fetchEndpointHosts(endpointId)
      .then((d) => setState(stamp(d)))
      .catch(() => {})
  }, [fetchEndpointHosts, endpointId])
  useEffect(() => {
    let cancelled = false
    fetchEndpointHosts(endpointId)
      .then((d) => !cancelled && setState(stamp(d)))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchEndpointHosts, endpointId])
  usePolling(load, REFRESH_SECONDS)

  const hosts = state?.d.hosts ?? []
  const { sorted, sort, toggleSort } = useSort(hosts, "name", "asc")
  if (!state || hosts.length === 0) return null
  const d = state.d
  const busiest = d.balance?.busiest_host ?? null

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Server className="h-3.5 w-3.5" />
          Hosts · {hosts.length}
        </span>
        {state.ageMin != null && <span className="text-[11px] text-muted-foreground">updated {state.ageMin === 0 ? "just now" : `${state.ageMin} min ago`}</span>}
      </div>
      <Balance d={d} />
      <div className="overflow-x-auto rounded-xl bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableHead label="Host" sortKey="name" sort={sort} onToggle={toggleSort} />
              <TableHead>Status</TableHead>
              <SortableHead label="CPU" sortKey="cpu_pct" sort={sort} onToggle={toggleSort} className="min-w-[9rem]" />
              <SortableHead label="Memory" sortKey="mem_pct" sort={sort} onToggle={toggleSort} className="min-w-[9rem]" />
              <SortableHead label="VMs" sortKey="vms_on" sort={sort} onToggle={toggleSort} className="text-right" />
              <SortableHead label="vCPU" sortKey="vcpu_alloc" sort={sort} onToggle={toggleSort} className="text-right" />
              <SortableHead label="TPS saved" sortKey="mem_tps_saved_mb" sort={sort} onToggle={toggleSort} className="text-right" />
              <SortableHead label="CPU ready" sortKey="cpu_ready_pct" sort={sort} onToggle={toggleSort} className="text-right" />
              <SortableHead label="Disk latency" sortKey="disk_latency_max_ms" sort={sort} onToggle={toggleSort} className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((h) => {
              const out = h.maintenance || h.connection !== "connected"
              return (
                <TableRow key={h.host_moref} className={cn(out && "text-muted-foreground")}>
                  <TableCell className="whitespace-nowrap">
                    <StatHint hint={hostHint(h)}>
                      <span className="font-mono text-xs">{h.name}</span>
                    </StatHint>
                    {h.name === busiest && (
                      <Badge variant="outline" className="ml-2 border-[#f9e2af]/50 text-[#f9e2af]" data-hint="The busiest host in service">
                        busiest
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Status h={h} />
                  </TableCell>
                  <TableCell>
                    <Meter value={h.cpu_pct} of={100} color={BLUE} title={`${(h.cpu_used_mhz / 1000).toFixed(1)} of ${(h.cpu_capacity_mhz / 1000).toFixed(0)} GHz`} />
                  </TableCell>
                  <TableCell>
                    <Meter value={h.mem_pct} of={100} color={TEAL} title={`${gbOfMb(h.mem_consumed_mb)} of ${gbOfMb(h.mem_capacity_mb)}`} />
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{h.vms_on ?? "—"}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{h.vcpu_alloc ?? "—"}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{gbOfMb(h.mem_tps_saved_mb)}</TableCell>
                  <TableCell className="text-right text-xs">
                    <Leveled text={formatPct(h.cpu_ready_pct)} level={cpuLevel(h.cpu_ready_pct)} />
                  </TableCell>
                  <TableCell className="text-right text-xs">
                    <Leveled text={h.disk_latency_max_ms == null ? "—" : `${Math.round(h.disk_latency_max_ms)} ms`} level={diskLevel(h.disk_latency_max_ms)} />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      {hosts.some((h) => memLatencyLevel(h.mem_latency_pct) !== "fine" && h.mem_latency_pct != null) && (
        <p className="flex items-center gap-1.5 text-[11px]" style={{ color: YELLOW }}>
          <AlertTriangle className="h-3 w-3" />
          Memory latency above zero on {hosts.filter((h) => (h.mem_latency_pct ?? 0) > 0).map((h) => h.name).join(", ")}.
        </p>
      )}
    </div>
  )
}

// --- Hosts over time ---

/** One color per host, in the API's order (present first, then by name), never cycled past 8 */
const HOST_COLORS = ["#89b4fa", "#fab387", "#a6e3a1", "#cba6f7", "#f9e2af", "#94e2d5", "#f5c2e7", "#eba0ac"]

type Row = { ts: string } & Record<string, EndpointHostSample | string | undefined>

/** The hosts' samples on one time axis: a row per timestamp, each host's sample under its name */
function mergeHosts(h: EndpointHostsHistory): Row[] {
  const byTs = new Map<string, Row>()
  for (const host of h.hosts)
    for (const sample of host.samples) {
      const row = byTs.get(sample.ts) ?? { ts: sample.ts }
      row[`h:${host.name}`] = sample
      byTs.set(sample.ts, row)
    }
  return [...byTs.values()].sort((a, b) => parseUtc(a.ts).getTime() - parseUtc(b.ts).getTime())
}

type Metric = {
  key: string
  title: string
  unit: string
  value: (s: EndpointHostSample) => number | null
  format: (v: number) => string
  tick?: (v: number) => string
  yMax?: number
  step?: boolean
  reference?: { value: number; label: string }
  /** More tooltip lines per host, from the same sample */
  extra?: (s: EndpointHostSample) => string | null
}

const pct0 = (v: number) => `${v.toFixed(0)}%`
const reclaimMb = (s: EndpointHostSample) =>
  s.mem_balloon_mb == null && s.mem_swapped_mb == null && s.mem_compressed_mb == null
    ? null
    : (s.mem_balloon_mb ?? 0) + (s.mem_swapped_mb ?? 0) + (s.mem_compressed_mb ?? 0)

/** Demand is collected since 2026-11-13: older samples hold 0, read as unknown */
const demandPct = (s: EndpointHostSample) => (s.cpu_demand_mhz ? (s.cpu_demand_pct ?? null) : null)

/** The CPU chart in its two modes: what the hosts use, or what their VMs ask for */
const CPU_USED: Metric = {
  key: "cpu",
  title: "CPU",
  unit: "% used",
  value: (s) => s.cpu_pct,
  format: pct0,
  yMax: 100,
  extra: (s) => {
    const d = demandPct(s)
    return d == null ? null : `demand ${pct0(d)} · gap ${Math.round(d - (s.cpu_pct ?? 0))} pts`
  },
}
const CPU_DEMAND: Metric = {
  ...CPU_USED,
  unit: "% demand",
  value: demandPct,
  extra: (s) => {
    const d = demandPct(s)
    return s.cpu_pct == null || d == null ? null : `used ${pct0(s.cpu_pct)} · gap ${Math.round(d - s.cpu_pct)} pts`
  },
}

const LOWER: Metric[] = [
  {
    key: "contention",
    title: "CPU contention",
    unit: "% latency",
    value: (s) => s.cpu_latency_pct,
    format: (v) => `${v.toFixed(2)}%`,
    tick: (v) => `${+v.toFixed(1)}%`,
    reference: { value: 10, label: "10%" },
    extra: (s) => (s.cpu_ready_pct == null ? null : `ready ${s.cpu_ready_pct.toFixed(2)}%`),
  },
  { key: "tps", title: "TPS saved", unit: "GB", value: (s) => (s.mem_tps_saved_mb == null ? null : s.mem_tps_saved_mb / 1024), format: formatGb, tick: gbTick },
  {
    key: "reclaim",
    title: "Memory reclaim",
    unit: "GB · balloon + swap + compressed",
    value: (s) => {
      const mb = reclaimMb(s)
      return mb == null ? null : mb / 1024
    },
    format: formatGb,
    tick: gbTick,
    extra: (s) =>
      reclaimMb(s) ? `balloon ${gbOfMb(s.mem_balloon_mb)} · swap ${gbOfMb(s.mem_swapped_mb)} · compr. ${gbOfMb(s.mem_compressed_mb)}` : null,
  },
]
const MEM: Metric = { key: "mem", title: "Memory", unit: "% consumed", value: (s) => s.mem_pct, format: pct0, yMax: 100 }

type HostLine = { name: string; color: string }

/** One host metric as a line per host; the tooltip lists every host, with its extra line */
function HostChart({ m, rows, series, resolution, header }: { m: Metric; rows: Row[]; series: LineSeries[]; resolution: EndpointHostsHistory["resolution"]; header?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-card p-4">
      <div className="mb-2 flex items-baseline gap-2 text-xs">
        <span className="text-sm font-semibold">{m.title}</span>
        <span className="text-muted-foreground">{m.unit}</span>
        {header && <span className="ml-auto">{header}</span>}
      </div>
      <TimeLines
        samples={rows}
        resolution={resolution}
        series={series}
        legend={false}
        step={m.step}
        value={(row, key) => {
          const sample = row[key] as EndpointHostSample | undefined
          return sample ? m.value(sample) : null
        }}
        note={
          m.extra &&
          ((row, key) => {
            const sample = row[key] as EndpointHostSample | undefined
            return sample ? m.extra!(sample) : null
          })
        }
        format={m.format}
        tick={m.tick}
        yMax={m.yMax}
        reference={m.reference}
        height={130}
      />
    </div>
  )
}

/** Powered-on VMs stacked per host: the cluster's total, and how it sits on the hosts */
function VmsStacked({ rows, hosts, resolution, focus }: { rows: Row[]; hosts: HostLine[]; resolution: EndpointHostsHistory["resolution"]; focus: string | null }) {
  const points = rows.map((r) => ({
    t: parseUtc(r.ts).getTime(),
    // null (VM list not read that run) leaves a gap; a host with no sample adds nothing
    ...Object.fromEntries(hosts.map((h) => { const p = r[`h:${h.name}`] as EndpointHostSample | undefined; return [h.name, p ? p.vms_on : 0] })),
  }))
  const timeTick = new Intl.DateTimeFormat("en-GB", { ...tzOption(), ...(resolution === "1d" ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" }) })
  return (
    <div className="min-w-0 rounded-xl bg-card p-4">
      <div className="mb-2 flex items-baseline gap-2 text-xs">
        <span className="text-sm font-semibold">VMs on</span>
        <span className="text-muted-foreground">powered on, stacked per host</span>
      </div>
      <ResponsiveContainer width="100%" height={130}>
        <AreaChart data={points} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#313244" />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t: number) => timeTick.format(t)} tick={{ fontSize: 10, fill: "#a6adc8" }} tickLine={false} axisLine={{ stroke: "#45475a" }} minTickGap={24} />
          <YAxis width={40} allowDecimals={false} tick={{ fontSize: 10, fill: "#7f849c" }} tickLine={false} axisLine={false} />
          <Tooltip
            isAnimationActive={false}
            {...ABOVE_PLOT}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as Record<string, number>
              const when = new Intl.DateTimeFormat("en-GB", { ...tzOption(), weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(p.t)
              return (
                <div className={`${HOVER_CARD_CLASS} ${ABOVE_PLOT_CARD}`}>
                  <div className="mb-0.5 text-muted-foreground">{when}</div>
                  <div className={HINT_ROWS}>
                    {[...hosts].reverse().map((h) => (
                      <div key={h.name} className="contents">
                        <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: h.color }} />
                        <span className="font-mono text-muted-foreground">{h.name}</span>
                        <span className={HINT_VALUE}>{p[h.name]} VMs</span>
                      </div>
                    ))}
                    <span className={ROW_TOTAL} />
                    <span className={`${ROW_TOTAL} text-muted-foreground`}>total</span>
                    <span className={`${ROW_TOTAL} ${HINT_VALUE}`}>{hosts.reduce((a, h) => a + (p[h.name] ?? 0), 0)} VMs</span>
                  </div>
                </div>
              )
            }}
          />
          {hosts.map((h) => (
            <Area key={h.name} dataKey={h.name} stackId="v" type="stepAfter" stroke="#181825" strokeWidth={1} fill={h.color} fillOpacity={focus !== null && focus !== h.name ? 0.15 : 0.85} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * Each host over the range, one line per host name in small multiples (CPU, memory, CPU ready,
 * TPS, VMs). A host replaced under the same name continues its line; one that left the cluster is
 * drawn dashed and muted up to when it was last seen. Clicking a host in the legend highlights it
 * in every chart.
 */
export function HostsHistory({ endpointId, range }: { endpointId: number; range: StatsRange }) {
  const { fetchEndpointHostsHistory } = useApi()
  const [history, setHistory] = useState<EndpointHostsHistory | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [cpuMode, setCpuMode] = useState<"used" | "demand">("used")

  const load = useCallback(() => {
    fetchEndpointHostsHistory(endpointId, range)
      .then(setHistory)
      .catch(() => {})
  }, [fetchEndpointHostsHistory, endpointId, range])
  useEffect(() => {
    let cancelled = false
    fetchEndpointHostsHistory(endpointId, range)
      .then((h) => !cancelled && setHistory(h))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchEndpointHostsHistory, endpointId, range])
  usePolling(load, REFRESH_SECONDS)

  const current = history?.range === range ? history : null
  if (!current) return history === null ? <Skeleton className="h-32 rounded-lg" /> : null
  if (current.hosts.length === 0) return null
  const rows = mergeHosts(current)
  const color = (i: number) => HOST_COLORS[i % HOST_COLORS.length]
  const series: LineSeries[] = current.hosts.map((h, i) => ({
    key: `h:${h.name}`,
    label: h.present ? h.name : `${h.name} (removed)`,
    color: color(i),
    faint: !h.present,
    dim: focus !== null && focus !== h.name,
  }))
  const lines: HostLine[] = current.hosts.map((h, i) => ({ name: h.name, color: color(i) }))
  const lastSeen = (ts: string | null) =>
    ts ? new Intl.DateTimeFormat("en-GB", { ...tzOption(), day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(parseUtc(ts)) : "unknown"

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Server className="h-3.5 w-3.5" />
          Hosts over time · {resolutionLabel(current.resolution)}
        </span>
        {focus && (
          <button type="button" onClick={() => setFocus(null)} className="text-xs font-medium text-[#89b4fa] hover:underline">
            Show all hosts
          </button>
        )}
      </div>
      {/* One legend for every chart; a host highlights everywhere */}
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs" role="group" aria-label="Hosts">
        {current.hosts.map((h, i) => (
          <button
            key={h.name}
            type="button"
            aria-pressed={focus === h.name}
            onClick={() => setFocus(focus === h.name ? null : h.name)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-opacity hover:bg-accent/40",
              focus !== null && focus !== h.name && "opacity-40",
              !h.present && "text-muted-foreground",
            )}
            aria-label={`${h.name}${h.host_morefs.length > 1 ? ` · replaced under the same name: ${h.host_morefs.join(" → ")}` : ""}${h.present ? "" : ` · removed, last seen ${lastSeen(h.last_seen)}`}`}
          >
            <span
              className="h-0.5 w-4 rounded"
              style={h.present ? { backgroundColor: color(i) } : { borderTop: `1.5px dashed ${color(i)}` }}
            />
            <span className="font-mono">{h.name}</span>
            {h.host_morefs.length > 1 && <span className="text-[10px] text-muted-foreground">replaced</span>}
            {!h.present && <span className="text-[10px]">removed · last seen {lastSeen(h.last_seen)}</span>}
          </button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <HostChart
          m={cpuMode === "used" ? CPU_USED : CPU_DEMAND}
          rows={rows}
          series={series}
          resolution={current.resolution}
          header={
            <div role="group" aria-label="CPU" className="flex rounded border border-[#313244] text-[11px]">
              {(["used", "demand"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={cpuMode === k}
                  onClick={() => setCpuMode(k)}
                  className={cn("px-1.5 py-0.5", cpuMode === k ? "bg-[#313244] text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {k}
                </button>
              ))}
            </div>
          }
        />
        <HostChart m={MEM} rows={rows} series={series} resolution={current.resolution} />
        <VmsStacked rows={rows} hosts={lines} resolution={current.resolution} focus={focus} />
        {LOWER.map((m) => (
          <HostChart key={m.key} m={m} rows={rows} series={series} resolution={current.resolution} />
        ))}
      </div>
    </div>
  )
}
