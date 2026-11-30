import { useCallback, useEffect, useState, type ReactNode } from "react"
import { AlertTriangle, Gauge } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import type { EndpointUsageHistory, EndpointUsageLive, EndpointUsageSample, StatsRange } from "@/types"
import { Skeleton } from "@/components/ui/skeleton"
import { RangeToggle } from "@/components/stats/range-toggle"
import { TimeLines } from "@/components/stats/time-lines"
import { HintCard, StatHint, type HintRow } from "@/components/stats/stat-hint"
import { formatDuration, loadUsageRange, resolutionLabel, saveUsageRange, USAGE_RANGES, formatGb, gbTick } from "@/lib/stats"
import { cn } from "@/lib/utils"
import { CPU_RULES, DISK_RULES, LEVEL_COLOR, MEM_LATENCY_RULES, cpuLevel, diskLevel, formatPct, memLatencyLevel, type Level } from "@/lib/contention"
import { EndpointHostsPanel, HostsHistory } from "@/components/endpoint-hosts"
import { FLASH_CARD, useFlashFocus } from "@/hooks/use-flash-focus"

/** A section a tile on the Endpoints list links to (`?focus=<key>`): its anchor id and, while flashed, the outline */
const focusable = (flash: string | null, key: string, className = "") => ({ id: `focus-${key}`, className: cn(className, "transition-shadow", flash === key && FLASH_CARD) })

const BLUE = "#89b4fa"
const MAUVE = "#cba6f7"
const TEAL = "#94e2d5"
const PEACH = "#fab387"
const YELLOW = "#f9e2af"
const RED = "#f38ba8"
const GREEN = "#a6e3a1"
const PINK = "#f5c2e7"

/** Samples are taken every 5 minutes */
const LIVE_REFRESH_SECONDS = 60

// null: that figure's section was not read in the last collect
const ghz = (mhz: number | null) => (mhz == null ? "—" : `${(mhz / 1000).toFixed(mhz >= 100_000 ? 0 : 1)} GHz`)
const gb = (v: number | null) => (v == null ? "—" : formatGb(v))
const n = (v: number | null) => (v == null ? "—" : v)
const ratio = (r: number | null) => (r === null ? "—" : `${r.toFixed(2)} : 1`)

/**
 * A resource against its physical capacity: the track is the capacity, the fill what is used,
 * a tick the demand, a hatched bar what VMs were given (it may run past the capacity).
 */
function ResourceBar({
  title,
  ratioLabel,
  hot,
  capacity,
  used,
  demand,
  allocated,
  format,
  extraHint,
  children,
  id,
  className,
}: {
  title: string
  ratioLabel: string
  hot: boolean
  capacity: number | null
  used: number | null
  demand?: number | null
  allocated?: number | null
  /** A value with its unit, for the hover card; null: not read */
  format: (v: number | null) => string
  /** More lines for the hover card, after the bar's own */
  extraHint?: HintRow[]
  children: ReactNode
  id?: string
  className?: string
}) {
  const scale = Math.max(capacity ?? 0, allocated ?? 0, used ?? 0, demand ?? 0) || 1
  const pct = (v: number) => `${Math.min(100, (v / scale) * 100)}%`
  const of = (v: number | null | undefined) => (capacity && v != null ? `${Math.round((v / capacity) * 100)}%` : "—")
  return (
    <div id={id} className={cn("space-y-1.5 rounded-xl bg-card p-4", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <span className={cn("font-mono text-xs font-semibold", hot ? "text-[#f9e2af]" : "text-foreground")} data-hint="Overcommit: allocated to VMs / physical">
          {ratioLabel}
        </span>
      </div>
      <StatHint
        className="block"
        hint={
          <HintCard
            title={title}
            rows={[
              { label: `used, ${of(used)}`, value: format(used), color: BLUE },
              ...(demand !== undefined ? [{ label: `demand, ${of(demand)}`, value: format(demand) }] : []),
              ...(allocated !== undefined ? [{ label: `given to VMs, ${of(allocated)} of capacity`, value: format(allocated), color: MAUVE }] : []),
              { label: "physical capacity", value: format(capacity) },
              ...(extraHint ?? []),
            ]}
          />
        }
      >
        <div className="flex items-center gap-2">
          <div className="relative h-6 flex-1">
            {allocated != null && (
              <div
                className="absolute inset-y-0 left-0 rounded border border-dashed border-[#cba6f7]"
                style={{
                  width: pct(allocated),
                  background: "repeating-linear-gradient(135deg, #cba6f733 0 3px, transparent 3px 7px)",
                }}
              />
            )}
            {/* The track is the capacity, styled as the shared Meter: the color at 15%, a border, round ends */}
            <div
              className="absolute left-0 top-[7px] h-2.5 overflow-hidden rounded-full border border-border"
              style={{ width: pct(capacity ?? scale), backgroundColor: `${BLUE}26` }}
            >
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, capacity && used != null ? (used / capacity) * 100 : 0)}%`, backgroundColor: BLUE }} />
            </div>
            {demand != null && <div className="absolute top-[3px] h-[18px] w-[3px] rounded bg-foreground" style={{ left: pct(demand) }} />}
            {capacity != null && <div className="absolute -top-0.5 h-7 border-l-2 border-[#7f849c]" style={{ left: pct(capacity) }} data-hint="Physical capacity" />}
          </div>
          <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground" data-hint="Used / physical capacity">
            {of(used)}
          </span>
        </div>
      </StatHint>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] text-muted-foreground">{children}</div>
    </div>
  )
}

function Em({ children }: { children: ReactNode }) {
  return <span className="text-foreground">{children}</span>
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-3 rounded-sm border border-border" style={{ backgroundColor: `${BLUE}26` }} /> physical capacity
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-3 rounded-sm" style={{ backgroundColor: BLUE }} /> used
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-[3px] rounded bg-foreground" /> demand
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-3 rounded-sm border border-dashed border-[#cba6f7]" /> allocated to VMs
      </span>
    </div>
  )
}

/** A reclaim figure: warn-colored above zero when it signals pressure (ballooning, swapping) */
function Reclaim({ label, mb, warn = false }: { label: string; mb: number | null | undefined; warn?: boolean }) {
  if (mb == null) return <span>{label} —</span>
  return (
    <span>
      {label} <span className={cn(warn && mb > 0 ? "font-semibold text-[#f9e2af]" : "text-foreground")}>{gb(mb / 1024)}</span>
    </span>
  )
}

function memoryReclaimRows(s: EndpointUsageSample): HintRow[] {
  const rows: HintRow[] = []
  if (s.mem_tps_saved_mb != null)
    rows.push({
      label: `saved by TPS${s.mem_consumed_mb ? `, ${Math.round((s.mem_tps_saved_mb / s.mem_consumed_mb) * 100)}% of consumed` : ""}`,
      value: gb(s.mem_tps_saved_mb / 1024),
      color: GREEN,
    })
  if (s.mem_balloon_mb != null) rows.push({ label: "ballooned", value: gb(s.mem_balloon_mb / 1024), color: s.mem_balloon_mb > 0 ? YELLOW : undefined })
  if (s.mem_swapped_mb != null) rows.push({ label: "swapped", value: gb(s.mem_swapped_mb / 1024), color: s.mem_swapped_mb > 0 ? YELLOW : undefined })
  if (s.mem_compressed_mb != null) rows.push({ label: "compressed, normal in small amounts", value: gb(s.mem_compressed_mb / 1024) })
  return rows
}


/** One contention figure against its rule-of-thumb thresholds, which its hover card states */
function ContentionTile({
  label,
  value,
  level,
  caption,
  rules,
}: {
  label: string
  value: string
  level: Level | null
  caption?: string
  rules: { fine: string; warn: string; critical: string; what: string }
}) {
  const color = level ? LEVEL_COLOR[level] : undefined
  return (
    <StatHint
      className="block"
      hint={
        <HintCard
          title={label}
          rows={[
            { label: rules.what, value: value },
            { label: "fine", value: rules.fine, color: GREEN },
            { label: "worth a look", value: rules.warn, color: YELLOW },
            { label: "contended", value: rules.critical, color: RED },
          ]}
        />
      }
    >
      <div className="flex h-full flex-col gap-1 rounded-xl bg-card p-4">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color ?? "#6c7086" }} />
          {label}
        </span>
        <span className="flex items-center gap-1.5 text-xl font-bold tabular-nums" style={{ color: level && level !== "fine" ? color : undefined }}>
          {level && level !== "fine" && <AlertTriangle className="h-4 w-4" />}
          {value}
        </span>
        {caption && <span className="text-[11px] text-muted-foreground">{caption}</span>}
      </div>
    </StatHint>
  )
}

const pctLevel = cpuLevel
const pctOf = formatPct

/** CPU ready and latency, memory latency, disk latency: is the cluster making VMs wait */
function Contention({ s }: { s: EndpointUsageSample }) {
  const memLevel = memLatencyLevel(s.mem_latency_pct)
  const dLevel = diskLevel(s.disk_latency_max_ms)
  const cpuRules = CPU_RULES
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">Contention</span>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ContentionTile
          label="CPU ready"
          value={pctOf(s.cpu_ready_pct)}
          level={pctLevel(s.cpu_ready_max_pct ?? s.cpu_ready_pct)}
          caption={s.cpu_ready_max_pct != null ? `average over hosts · worst host ${pctOf(s.cpu_ready_max_pct)}` : "average over hosts"}
          rules={{ ...cpuRules, what: "of the time VMs were ready but not scheduled" }}
        />
        <ContentionTile
          label="CPU latency"
          value={pctOf(s.cpu_latency_pct)}
          level={pctLevel(s.cpu_latency_pct)}
          caption="ready, co-stop and the rest"
          rules={{ ...cpuRules, what: "of the time VMs waited for CPU" }}
        />
        <ContentionTile
          label="Memory latency"
          value={pctOf(s.mem_latency_pct)}
          level={memLevel}
          caption="waiting on swapped or compressed memory"
          rules={{ ...MEM_LATENCY_RULES, what: "of the time VMs waited on reclaimed memory" }}
        />
        <ContentionTile
          label="Disk latency"
          value={s.disk_latency_max_ms == null ? "—" : `${Math.round(s.disk_latency_max_ms)} ms`}
          level={dLevel}
          caption="worst device over 5 minutes"
          rules={{ ...DISK_RULES, what: "worst device latency" }}
        />
      </div>
    </div>
  )
}

function LiveBars({ live, s, flash }: { live: EndpointUsageLive; s: EndpointUsageSample; flash: string | null }) {
  const otherVcpu = s.vcpu_alloc == null || s.vcpu_alloc_zpods == null ? null : Math.max(0, s.vcpu_alloc - s.vcpu_alloc_zpods)
  const zpodShare = s.vcpu_alloc && s.vcpu_alloc_zpods != null ? (s.vcpu_alloc_zpods / s.vcpu_alloc) * 100 : 0
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <ResourceBar
        {...focusable(flash, "cpu")}
        title="CPU"
        ratioLabel={`${ratio(live.vcpu_per_core)} vCPU/core`}
        hot={(live.vcpu_per_core ?? 0) > 4}
        capacity={s.cpu_capacity_mhz}
        used={s.cpu_used_mhz}
        demand={s.cpu_demand_mhz}
        format={ghz}
      >
        <span>
          used <Em>{ghz(s.cpu_used_mhz)}</Em> of {ghz(s.cpu_capacity_mhz)}
        </span>
        <span>
          demand <Em>{ghz(s.cpu_demand_mhz)}</Em> (max {ghz(s.cpu_demand_max_mhz)})
        </span>
        <span>
          allocated <Em>{n(s.vcpu_alloc)} vCPU</Em> on {s.cores} cores ({ratio(live.vcpu_per_thread)} per thread)
        </span>
      </ResourceBar>
      <ResourceBar
        {...focusable(flash, "memory")}
        title="Memory"
        ratioLabel={`${ratio(live.vram_ratio)} vRAM`}
        hot={(live.vram_ratio ?? 0) > 1.2}
        capacity={s.mem_capacity_mb}
        used={s.mem_consumed_mb}
        demand={s.mem_demand_mb}
        allocated={s.vram_alloc_mb}
        format={(mb) => gb(mb == null ? null : mb / 1024)}
        extraHint={memoryReclaimRows(s)}
      >
        <span>
          consumed <Em>{gb(s.mem_consumed_mb == null ? null : s.mem_consumed_mb / 1024)}</Em> of {gb(s.mem_capacity_mb / 1024)}
        </span>
        <span>
          demand <Em>{gb(s.mem_demand_mb / 1024)}</Em>
        </span>
        <span>
          allocated <Em>{gb(s.vram_alloc_mb == null ? null : s.vram_alloc_mb / 1024)}</Em>
        </span>
        {s.mem_tps_saved_mb != null && (
          <span data-hint="Transparent page sharing: guest memory shared between and within VMs, zero pages included">
            TPS saves <Em>{gb(s.mem_tps_saved_mb / 1024)}</Em>
            {s.mem_consumed_mb ? ` (${Math.round((s.mem_tps_saved_mb / s.mem_consumed_mb) * 100)}% of consumed)` : ""}
          </span>
        )}
        {(s.mem_balloon_mb != null || s.mem_swapped_mb != null || s.mem_compressed_mb != null) && (
          <span data-hint="Memory taken back from VMs: ballooning and swapping signal pressure; a little compression is normal">
            reclaim <Reclaim label="ballooned" mb={s.mem_balloon_mb} warn /> · <Reclaim label="swapped" mb={s.mem_swapped_mb} warn /> ·{" "}
            <Reclaim label="compressed" mb={s.mem_compressed_mb} />
          </span>
        )}
      </ResourceBar>
      <ResourceBar
        {...focusable(flash, "storage")}
        title="Storage · zPod datastore"
        ratioLabel={`${ratio(live.storage_ratio)} thin`}
        hot={(live.storage_ratio ?? 0) > 1.15}
        capacity={s.ds_capacity_gb}
        used={s.ds_used_gb}
        allocated={s.ds_provisioned_gb}
        format={gb}
      >
        <span>
          used <Em>{gb(s.ds_used_gb)}</Em> of {gb(s.ds_capacity_gb)}
        </span>
        <span>
          provisioned <Em>{gb(s.ds_provisioned_gb)}</Em>
        </span>
        <span>
          free <Em>{gb(s.ds_capacity_gb == null || s.ds_used_gb == null ? null : Math.max(0, s.ds_capacity_gb - s.ds_used_gb))}</Em>
        </span>
      </ResourceBar>
      <div className="space-y-2 rounded-xl bg-card p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold">vCPU on this cluster</span>
          <span className="text-xs text-muted-foreground">zPods vs other VMs</span>
        </div>
        <div className="flex h-3 gap-0.5 overflow-hidden rounded" data-hint={`zPod vApps ${n(s.vcpu_alloc_zpods)} vCPU\nother VMs ${n(otherVcpu)} vCPU`}>
          {otherVcpu == null ? (
            <div className="flex-1 rounded border border-border" />
          ) : (
            <>
              <div style={{ width: `${zpodShare}%`, backgroundColor: BLUE }} />
              <div className="flex-1" style={{ backgroundColor: PEACH }} />
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: BLUE }} />
            zPods {n(s.vcpu_alloc_zpods)} vCPU{otherVcpu == null ? "" : ` (${Math.round(zpodShare)}%)`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: PEACH }} />
            other VMs {n(otherVcpu)} vCPU
          </span>
        </div>
        <div className="font-mono text-[11px] text-muted-foreground">
          {n(s.zpods)} zPods · {n(s.zpod_vms)} of {n(s.vms)} powered-on VMs in zPods · vRAM {gb(s.vram_alloc_zpods_mb == null ? null : s.vram_alloc_zpods_mb / 1024)} of{" "}
          {gb(s.vram_alloc_mb == null ? null : s.vram_alloc_mb / 1024)}
        </div>
      </div>
    </div>
  )
}

function History({ history }: { history: EndpointUsageHistory }) {
  const res = history.resolution
  const samples = history.samples
  const last = samples[samples.length - 1]
  const pctOf = (v: number | null, cap: number) => (cap && v != null ? (v / cap) * 100 : null)
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">CPU demand</span>
          <span className="text-muted-foreground">% of capacity</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[{ key: "demand", label: "demand", color: BLUE }]}
          value={(s) => pctOf(s.cpu_demand_mhz, s.cpu_capacity_mhz)}
          format={(v) => `${Math.round(v)}%`}
          reference={{ value: 80, label: "80%" }}
          yMax={100}
        />
      </div>
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">Memory</span>
          <span className="text-muted-foreground">% of capacity</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[
            { key: "consumed", label: "consumed", color: BLUE },
            { key: "demand", label: "demand", color: TEAL },
          ]}
          value={(s, k) => pctOf(k === "consumed" ? s.mem_consumed_mb : s.mem_demand_mb, s.mem_capacity_mb)}
          format={(v) => `${Math.round(v)}%`}
          yMax={100}
        />
      </div>
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">Storage</span>
          <span className="text-muted-foreground">GB</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[
            { key: "used", label: "used", color: BLUE },
            { key: "provisioned", label: "provisioned", color: MAUVE },
          ]}
          value={(s, k) => (k === "used" ? s.ds_used_gb : s.ds_provisioned_gb)}
          format={formatGb}
          tick={gbTick}
          reference={last?.ds_capacity_gb != null ? { value: last.ds_capacity_gb, label: "capacity" } : undefined}
        />
      </div>
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">Contention</span>
          <span className="text-muted-foreground">% of time</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[
            { key: "ready", label: "CPU ready, average", color: BLUE },
            { key: "ready_max", label: "CPU ready, worst host", color: BLUE, faint: true },
            { key: "latency", label: "CPU latency", color: MAUVE },
          ]}
          value={(s, k) => (k === "ready" ? s.cpu_ready_pct : k === "ready_max" ? s.cpu_ready_max_pct : s.cpu_latency_pct) ?? null}
          format={(v) => `${v.toFixed(2)}%`}
          tick={(v) => `${+v.toFixed(1)}%`}
          reference={{ value: 5, label: "5%" }}
        />
      </div>
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">Memory reclaim</span>
          <span className="text-muted-foreground">GB</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[
            { key: "tps", label: "saved by TPS", color: GREEN },
            { key: "balloon", label: "ballooned", color: YELLOW },
            { key: "swapped", label: "swapped", color: RED },
            { key: "compressed", label: "compressed", color: PINK },
          ]}
          value={(s, k) => {
            const mb = k === "tps" ? s.mem_tps_saved_mb : k === "balloon" ? s.mem_balloon_mb : k === "swapped" ? s.mem_swapped_mb : s.mem_compressed_mb
            return mb == null ? null : mb / 1024
          }}
          format={formatGb}
          tick={gbTick}
        />
      </div>
      <div className="rounded-xl bg-card p-4">
        <div className="mb-2 flex items-baseline gap-2 text-xs">
          <span className="text-sm font-semibold">vCPU : core</span>
          <span className="text-muted-foreground">overcommit</span>
        </div>
        <TimeLines
          samples={samples}
          resolution={res}
          series={[{ key: "ratio", label: "vCPU per core", color: MAUVE }]}
          value={(s) => (s.cores && s.vcpu_alloc != null ? s.vcpu_alloc / s.cores : null)}
          format={(v) => `${v.toFixed(1)} vCPU per core`}
          tick={(v) => v.toFixed(1)}
        />
      </div>
    </div>
  )
}

/** An endpoint's vSphere usage: live against capacity, then history. Superadmins only. */
export function EndpointUsage({ endpointId }: { endpointId: number }) {
  const { fetchEndpointUsageLive, fetchEndpointUsageHistory } = useApi()
  const [live, setLive] = useState<EndpointUsageLive | null>(null)
  const [liveError, setLiveError] = useState(false)
  const [range, setRange] = useState<StatsRange>(loadUsageRange)
  const [history, setHistory] = useState<EndpointUsageHistory | null>(null)

  const loadLive = useCallback(() => {
    fetchEndpointUsageLive(endpointId)
      .then((l) => {
        setLive(l)
        setLiveError(false)
      })
      .catch(() => setLiveError(true))
  }, [fetchEndpointUsageLive, endpointId])

  useEffect(() => {
    let cancelled = false
    fetchEndpointUsageLive(endpointId)
      .then((l) => !cancelled && setLive(l))
      .catch(() => !cancelled && setLiveError(true))
    return () => {
      cancelled = true
    }
  }, [fetchEndpointUsageLive, endpointId])
  usePolling(loadLive, LIVE_REFRESH_SECONDS)

  useEffect(() => {
    let cancelled = false
    fetchEndpointUsageHistory(endpointId, range)
      .then((h) => !cancelled && setHistory(h))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchEndpointUsageHistory, endpointId, range])

  const s = live?.sample ?? null
  const flash = useFlashFocus("focus", !!s)
  const current = history?.range === range ? history : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Gauge className="h-4 w-4" />
          Usage
        </h3>
        {s && (
          <span className="font-mono text-[11px] text-muted-foreground">
            {s.hosts} hosts · {s.cores} cores / {s.threads} threads · {gb(s.mem_capacity_mb / 1024)}
            {live?.age_seconds != null && ` · sampled ${formatDuration(live.age_seconds)} ago`}
          </span>
        )}
      </div>
      {!live ? (
        liveError ? (
          <p className="text-sm text-muted-foreground">Could not load the usage.</p>
        ) : (
          <Skeleton className="h-28" />
        )
      ) : !live.collecting ? (
        <p className="text-sm text-muted-foreground">Usage collection is off.</p>
      ) : !s ? (
        <p className="text-sm text-muted-foreground">No sample yet: the first one is taken within 5 minutes.</p>
      ) : (
        <>
          <Legend />
          <LiveBars live={live} s={s} flash={flash} />
          <div {...focusable(flash, "contention", "rounded-xl ring-offset-4 ring-offset-background")}>
            <Contention s={s} />
          </div>
          <div {...focusable(flash, "hosts", "rounded-xl ring-offset-4 ring-offset-background")}>
            <EndpointHostsPanel endpointId={endpointId} />
          </div>
        </>
      )}
      {live?.collecting && (
        <>
          <div className="flex items-center gap-3 pt-1">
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
          {current ? <History history={current} /> : <Skeleton className="h-40" />}
          <HostsHistory endpointId={endpointId} range={range} />
        </>
      )}
    </div>
  )
}
