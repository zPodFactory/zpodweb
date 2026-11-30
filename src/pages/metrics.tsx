import { useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { PageTabs } from "@/components/page-tabs"
import { useTabParam } from "@/hooks/use-tab-param"
import { FLASH_CARD, useFlashFocus } from "@/hooks/use-flash-focus"
import { AlertTriangle, AreaChart as AreaChartIcon, BarChart3, EyeOff } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { useStats } from "@/hooks/use-stats"
import { usePolling } from "@/hooks/use-polling"
import { useAuthStore } from "@/stores/auth-store"
import type { EndpointUsageHistory, LibraryStorage, StatsBucketSize, StatsComponentTiming, StatsEngine, StatsEngineFlow, StatsEngineLive, StatsLibrary, StatsRange, ZpodsUsage } from "@/types"
import { toast } from "sonner"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { freeSpaceColor, heatScale } from "@/lib/heat"
import { Skeleton } from "@/components/ui/skeleton"
import { ProfileLink } from "@/components/entity-links"
import { RangeToggle } from "@/components/stats/range-toggle"
import { RankBars } from "@/components/stats/rank-bars"
import { TimeLines, type LineSeries, type TooltipRow } from "@/components/stats/time-lines"
import { reclaimedMb } from "@/lib/memory"
import { ComponentUsage } from "@/components/stats/library-usage"
import { MemoryBreakdown } from "@/components/stats/memory-breakdown"
import { StatPanel, StatTile } from "@/components/stats/stat-tile"
import { BucketBars, type BarRow, type BarSeries } from "@/components/stats/bucket-bars"
import { bucketLabels, bucketTicks, formatDuration, formatLifetime, loadStatsAll, loadStatsRange, parseUtc, resolutionLabel, saveStatsAll, saveStatsRange, formatGb, gbTick } from "@/lib/stats"
import { apiErrorDetail, cn, formatDateTime } from "@/lib/utils"
import { usePrefectUi } from "@/lib/prefect"

const BLUE = "#89b4fa"
const PEACH = "#fab387"
const GREEN = "#a6e3a1"
const RED = "#f38ba8"
const MAROON = "#eba0ac"
const YELLOW = "#f9e2af"
const MAUVE = "#cba6f7"
const TEAL = "#94e2d5"

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "zpods", label: "zPods" },
  { key: "endpoints", label: "Endpoints" },
  { key: "engine", label: "Engine (Prefect)" },
] as const

/** Bucket rows for BucketBars: the axis tick, the tooltip title and the values */
function toRows<B extends { start: string }>(bucket: StatsBucketSize, tz: string, buckets: B[], pick: (b: B) => Record<string, number>): BarRow[] {
  const starts = buckets.map((b) => b.start)
  const ticks = bucketTicks(bucket, tz, starts)
  const labels = bucketLabels(bucket, tz, starts)
  return buckets.map((b, i) => ({ tick: ticks[i], label: labels[i], ...pick(b) }))
}

const dur = (s: number | null) => (s === null ? "—" : formatDuration(s))

function Loading({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", className)}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-[120px] rounded-lg" />
      ))}
    </div>
  )
}

function Failed({ what }: { what: string }) {
  return <p className="rounded-lg border p-4 text-sm text-muted-foreground">Could not load the {what}.</p>
}

function Unreachable() {
  return (
    <p className="flex items-center gap-2 rounded-lg border border-[#f9e2af]/30 bg-[#f9e2af]/5 p-3 text-sm text-[#f9e2af]">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      The engine (Prefect) could not be reached: flow run figures are missing or partial.
    </p>
  )
}

function Grid({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("grid gap-4", className)}>{children}</div>
}

const FLOW_SERIES: BarSeries[] = [
  { key: "completed", label: "completed", color: GREEN },
  { key: "failed", label: "failed or crashed", color: RED },
  { key: "cancelled", label: "cancelled", color: "#7f849c" },
]

/** /stats/engine/live is cached 5 s server-side */
const LIVE_REFRESH_SECONDS = 10

const engineRow = (b: { completed: number; failed: number; crashed: number; cancelled: number }) => ({
  completed: b.completed,
  failed: b.failed + b.crashed,
  cancelled: b.cancelled,
})

const flowTotal = (f: StatsEngineFlow) => f.completed + f.failed + f.crashed + f.cancelled

// --- Overview ---

/** Says which zPods and users the figures leave out, with a switch to count them too */
function Excluded({ prefixes, all, onToggle }: { prefixes?: string[]; all: boolean; onToggle: () => void }) {
  if (!prefixes?.length && !all) return null
  const names = prefixes?.length ? prefixes.map((p) => `${p}*`).join(", ") : "test zPods"
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <EyeOff className="h-3.5 w-3.5" />
      <span>{all ? <>Counting everything, {names} included.</> : <>zPods and users named <span className="font-mono">{names}</span> are left out.</>}</span>
      <button type="button" onClick={onToggle} className="font-medium text-[#89b4fa] hover:underline">
        {all ? "Leave them out" : "Include them"}
      </button>
    </div>
  )
}

const gb = formatGb

/** The library filesystem: components, other use and free space, with zcli's thresholds */
function StorageGauge({ s }: { s: LibraryStorage }) {
  const level = s.free_pct < 10 ? "critical" : s.free_pct < 20 ? "warning" : null
  const levelColor = level === "critical" ? RED : YELLOW
  const pctOf = (v: number) => `${(v / (s.total_gb || 1)) * 100}%`
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xl font-bold tabular-nums">
          <span style={{ color: freeSpaceColor(s.free_gb) }}>{gb(s.free_gb)}</span>
          <span className="text-base font-medium text-muted-foreground"> free of {gb(s.total_gb)}</span>
        </span>
        {level ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: levelColor }}>
            <AlertTriangle className="h-3.5 w-3.5" />
            {level} · {s.free_pct.toFixed(0)}% free
          </span>
        ) : (
          <span className="text-xs tabular-nums text-muted-foreground">{s.free_pct.toFixed(0)}% free</span>
        )}
      </div>
      <StatHint
        className="block"
        hint={
          <HintCard
            title="Library filesystem"
            rows={[
              { label: "components", value: gb(s.components_gb), color: TEAL },
              { label: "other", value: gb(s.other_gb), color: "#7f849c" },
              { label: "free", value: gb(s.free_gb), color: freeSpaceColor(s.free_gb) },
              { label: "total", value: gb(s.total_gb) },
            ]}
          />
        }
      >
        <div className="flex h-2.5 overflow-hidden rounded-full border border-border bg-[#94e2d5]/15">
          {/* the used bar carries the warning: its end turns yellow under 100 GB free, peach under 50, red under 25 */}
          <div
            className="rounded-l-full"
            style={{
              width: pctOf(s.used_gb),
              background: (() => {
                const comp = (s.components_gb / (s.used_gb || 1)) * 100
                const end = s.free_gb < 100 ? freeSpaceColor(s.free_gb) : "#7f849c"
                return `linear-gradient(90deg, ${TEAL} 0%, ${TEAL} ${comp}%, #7f849c ${comp}%, #7f849c ${Math.max(comp, 80)}%, ${end} 100%)`
              })(),
            }}
          />
        </div>
      </StatHint>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: TEAL }} />
          components <span className="tabular-nums text-foreground">{gb(s.components_gb)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[#7f849c]" />
          other <span className="tabular-nums text-foreground">{gb(s.other_gb)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm border border-border bg-[#94e2d5]/15" />
          free
        </span>
      </div>
      <p className="text-[11px] text-muted-foreground">measured {formatDateTime(s.sampled_at)}</p>
    </div>
  )
}

/** Library storage: the gauge, the space per component type and the free space over the range */
function LibraryStorageRow({ range, library }: { range: StatsRange; library: StatsLibrary }) {
  const api = useApi()
  const history = useStats(api.fetchLibraryStorageHistory, range)
  const s = library.storage
  if (s === undefined) return null
  const h = history.data
  return (
    <Grid className="lg:grid-cols-2">
      <StatPanel title="Space by component" hint="GB, largest first">
        <RankBars
          items={(library.by_type ?? []).slice(0, 6).map((t) => ({
            key: t.component_name,
            label: (
              <span>
                <span className="font-mono">{t.component_name}</span>
                <span className="text-muted-foreground"> · {t.components}</span>
              </span>
            ),
            value: Math.round(t.size_gb),
            title: `${t.components} component${t.components === 1 ? "" : "s"}, ${t.size_gb.toFixed(1)} GB`,
          }))}
          color={TEAL}
          empty="No component downloaded"
        />
      </StatPanel>
      <StatPanel title="Free space" hint={h ? `GB, ${resolutionLabel(h.resolution)}` : undefined}>
        {h ? (
          <TimeLines
            samples={h.samples}
            series={[{ key: "free", label: "free", color: TEAL }]}
            resolution={h.resolution}
            value={(x) => x.free_gb}
            format={formatGb}
            tick={gbTick}
            reference={s ? { value: s.total_gb * 0.2, label: "20% free" } : undefined}
            height={150}
          />
        ) : history.error ? (
          <p className="text-sm text-muted-foreground">Could not load the history.</p>
        ) : (
          <Skeleton className="h-[150px]" />
        )}
      </StatPanel>
    </Grid>
  )
}

function OverviewTab({ range, all, onToggleAll }: { range: StatsRange; all: boolean; onToggleAll: () => void }) {
  const api = useApi()
  // ?focus=library-storage (the Factory and Libraries pages' links): scroll here and flash ~3 s
  const flash = useFlashFocus("focus", true)
  const overview = useStats(api.fetchStatsOverview, range, true, all)
  const engine = useStats(api.fetchStatsEngine, range, true, all)
  const users = useStats(api.fetchStatsUsers, range, true, all)
  const library = useStats(api.fetchStatsLibrary, range, true, all)
  const o = overview.data
  const e = engine.data

  if (overview.error && !o) return <Failed what="statistics" />
  if (!o) return <Loading />

  const runs = e ? e.flows.reduce((a, f) => a + flowTotal(f), 0) : null

  return (
    <div className="space-y-4">
      <Excluded prefixes={o.excluded_prefixes} all={all} onToggle={onToggleAll} />
      {e && !e.prefect_reachable && <Unreachable />}
      <Grid className="sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Active zPods"
          color={BLUE}
          value={o.active_now}
          caption={`of the ${o.active_peak} peak in range`}
          bar={{ value: o.active_now, of: Math.max(1, o.active_peak), pct: true, hint: <HintCard title="Active zPods" rows={[{ label: "now", value: o.active_now, color: BLUE }, { label: "peak in range", value: o.active_peak }]} /> }}
        />
        <StatTile
          label="Flow runs succeeded"
          color={GREEN}
          value={e?.success_rate != null ? Math.round(e.success_rate) : "…"}
          unit={e?.success_rate != null ? "%" : undefined}
          caption={e ? (runs ? `${e.flows.reduce((a, f) => a + f.completed, 0)} of ${runs} runs in range` : "no runs in range") : undefined}
          bar={
            e?.success_rate != null
              ? {
                  value: e.success_rate,
                  of: 100,
                  pct: true,
                  hint: (
                    <HintCard
                      title="Flow runs in range"
                      rows={[
                        { label: "completed", value: e.flows.reduce((a, f) => a + f.completed, 0), color: GREEN },
                        { label: "failed or crashed", value: e.flows.reduce((a, f) => a + f.failed + f.crashed, 0), color: RED },
                        { label: "cancelled, not counted", value: e.flows.reduce((a, f) => a + f.cancelled, 0), color: "#7f849c" },
                      ]}
                    />
                  ),
                }
              : undefined
          }
        />
        <StatTile
          label="Users"
          color={MAUVE}
          value={users.data ? users.data.total : "…"}
          caption={users.data ? `${users.data.active_30d} active in 30 d` : undefined}
          bar={
            users.data
              ? {
                  value: users.data.active_30d,
                  of: Math.max(1, users.data.total),
                  label: String(users.data.active_30d),
                  hint: (
                    <HintCard
                      title="Users"
                      rows={[
                        { label: "enabled", value: users.data.enabled, color: MAUVE },
                        { label: "disabled", value: users.data.disabled },
                        { label: "superadmins", value: users.data.superadmins },
                        { label: "active in 7 days", value: users.data.active_7d },
                        { label: "active in 30 days", value: users.data.active_30d },
                        { label: "groups", value: users.data.groups },
                      ]}
                    />
                  ),
                }
              : undefined
          }
        />
        <StatTile
          label="Library components"
          color={TEAL}
          value={library.data ? library.data.active : "…"}
          caption={
            library.data
              ? `${(library.data.usage ?? []).filter((u) => (u.deploys_30d ?? u.deployed) > 0).length} deployed in 30 d · ${library.data.add_failed} failed adds`
              : undefined
          }
          bar={
            library.data
              ? {
                  value: (library.data.usage ?? []).filter((u) => (u.deploys_30d ?? u.deployed) > 0).length,
                  of: Math.max(1, library.data.active),
                  label: String((library.data.usage ?? []).filter((u) => (u.deploys_30d ?? u.deployed) > 0).length),
                  hint: (
                    <HintCard
                      title="Components"
                      rows={[
                        { label: "enabled", value: library.data.active, color: TEAL },
                        { label: "in the catalogs", value: library.data.components },
                        { label: "failed adds in range", value: library.data.add_failed },
                      ]}
                    />
                  ),
                }
              : undefined
          }
        />
      </Grid>
      <Grid className="lg:grid-cols-2">
        <StatPanel id="focus-library-storage" title="Library storage" className={cn("scroll-mt-20 transition-shadow duration-500", flash === "library-storage" && FLASH_CARD)}>
          {library.data?.storage ? <StorageGauge s={library.data.storage} /> : <p className="text-sm text-muted-foreground">Not measured yet: storage is measured hourly.</p>}
        </StatPanel>
        <StatPanel title="Top profiles">
          <RankBars
            items={o.top_profiles.map((p) => ({ key: p.profile, label: <ProfileLink name={p.profile} />, value: p.created }))}
            empty="No zPods created in range"
            inline
          />
        </StatPanel>
      </Grid>
      {library.data?.usage && (
        <StatPanel title="Component usage">
          <ComponentUsage library={library.data} onChanged={library.reload} />
        </StatPanel>
      )}
      <Grid className="lg:grid-cols-2">
        <StatPanel title="zPods created and deleted" hint={`per ${o.bucket}`}>
          <BucketBars
            rows={toRows(o.bucket, o.tz, o.buckets, (b) => ({ created: b.created, deleted: b.deleted }))}
            series={[
              { key: "created", label: "created", color: BLUE },
              { key: "deleted", label: "deleted", color: PEACH },
            ]}
            fill
          />
        </StatPanel>
        <StatPanel title="Flow runs by final state" hint={e ? `per ${e.bucket}` : undefined}>
          {e ? (
            <BucketBars rows={toRows(e.bucket, e.tz, e.buckets, engineRow)} series={FLOW_SERIES} stacked fill />
          ) : engine.error ? (
            <p className="text-sm text-muted-foreground">Could not load the engine figures.</p>
          ) : (
            <Skeleton className="h-[190px]" />
          )}
        </StatPanel>
      </Grid>
      {library.data && <LibraryStorageRow range={range} library={library.data} />}
    </div>
  )
}

// --- zPods ---

/** Superadmins: the zPods' live vSphere usage, not tied to the range */
function FleetUsage({ all }: { all: boolean }) {
  const { fetchZpodsUsage } = useApi()
  const [usage, setUsage] = useState<ZpodsUsage | null>(null)
  const [failed, setFailed] = useState(false)
  usePolling(() => {
    fetchZpodsUsage(all).then(setUsage).catch(() => {})
  }, 60)
  useEffect(() => {
    let cancelled = false
    fetchZpodsUsage(all)
      .then((u) => !cancelled && setUsage(u))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [fetchZpodsUsage, all])

  if (!usage) return failed ? null : <Skeleton className="h-40 rounded-lg" />
  if (!usage.collecting) return <p className="rounded-lg border p-4 text-sm text-muted-foreground">vSphere usage collection is off.</p>
  const sampled = usage.sampled_at ? formatDateTime(usage.sampled_at) : "not sampled yet"
  const gbOf = (mb: number | null) => (mb === null ? "—" : `${(mb / 1024).toFixed(0)} GB`)
  const ghzOf = (mhz: number | null) => (mhz === null ? "—" : `${(mhz / 1000).toFixed(1)} GHz`)
  // each column on its own scale, min to max: colour on the number only, so the table stays calm
  const hv = {
    vcpu: heatScale(usage.heaviest.map((z) => z.vcpu)),
    vmem: heatScale(usage.heaviest.map((z) => z.vmem_mb)),
    cpu: heatScale(usage.heaviest.map((z) => z.cpu_used_mhz)),
    mem: heatScale(usage.heaviest.map((z) => z.mem_host_mb)),
    disk: heatScale(usage.heaviest.map((z) => z.disk_provisioned_gb)),
  }
  const hp = {
    vcpu: heatScale(usage.profiles.map((p) => p.vcpu_recorded)),
    cpu: heatScale(usage.profiles.map((p) => p.cpu_used_mhz)),
    mem: heatScale(usage.profiles.map((p) => p.mem_host_mb)),
  }
  return (
    <Grid className="xl:grid-cols-2">
      <StatPanel title="Heaviest zPods" hint={`live · ${sampled} · lighter → heavier per column`}>
        {usage.heaviest.length === 0 ? (
          <p className="text-sm text-muted-foreground">No zPod sampled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-1.5 pr-2 text-left font-medium">zPod</th>
                  <th className="px-2 text-left font-medium">Profile</th>
                  <th className="px-2 text-right font-medium">vCPU</th>
                  <th className="px-2 text-right font-medium">vMEM</th>
                  <th className="px-2 text-right font-medium">CPU used</th>
                  <th className="px-2 text-right font-medium">Host mem consumed</th>
                  <th className="pl-2 text-right font-medium">Disk prov.</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {usage.heaviest.map((z) => (
                  <tr key={z.zpod_id} className="border-b border-border/50 last:border-0">
                    <td className="py-1.5 pr-2">
                      <Link to={`/zpods/${z.zpod_id}`} className="font-medium text-primary hover:underline">
                        {z.zpod_name}
                      </Link>
                    </td>
                    <td className="px-2">
                      <ProfileLink name={z.profile} />
                    </td>
                    <td className="px-2 text-right" style={{ color: hv.vcpu(z.vcpu) }}>{z.vcpu}</td>
                    <td className="px-2 text-right" style={{ color: hv.vmem(z.vmem_mb) }}>{gbOf(z.vmem_mb)}</td>
                    <td className="px-2 text-right" style={{ color: hv.cpu(z.cpu_used_mhz) }}>{ghzOf(z.cpu_used_mhz)}</td>
                    <td className="px-2 text-right" style={{ color: hv.mem(z.mem_host_mb) }}>{gbOf(z.mem_host_mb)}</td>
                    <td className="pl-2 text-right" style={{ color: hv.disk(z.disk_provisioned_gb) }}>{gb(z.disk_provisioned_gb)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StatPanel>
      <StatPanel title="Footprint per profile" hint="average per zPod">
        {usage.profiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No zPod sampled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-1.5 pr-2 text-left font-medium">Profile</th>
                  <th className="px-2 text-right font-medium">zPods</th>
                  <th className="px-2 text-right font-medium">
                    <StatHint hint="Sizing recorded at deploy, average per zPod">Deployed</StatHint>
                  </th>
                  <th className="px-2 text-right font-medium">Live CPU</th>
                  <th className="pl-2 text-right font-medium">Live host mem</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {usage.profiles.map((p) => (
                  <tr key={p.profile} className="border-b border-border/50 last:border-0">
                    <td className="py-1.5 pr-2">
                      <ProfileLink name={p.profile} />
                    </td>
                    <td className="px-2 text-right">{p.zpods}</td>
                    <td className="whitespace-nowrap px-2 text-right" style={{ color: hp.vcpu(p.vcpu_recorded) }}>
                      {p.vcpu_recorded === null ? "—" : `${Math.round(p.vcpu_recorded)} vCPU · ${Math.round(p.vmem_recorded_gb ?? 0)} GB`}
                    </td>
                    <td className="px-2 text-right" style={{ color: hp.cpu(p.cpu_used_mhz) }}>{ghzOf(p.cpu_used_mhz)}</td>
                    <td className="pl-2 text-right" style={{ color: hp.mem(p.mem_host_mb) }}>{gbOf(p.mem_host_mb)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StatPanel>
    </Grid>
  )
}

function ZpodsTab({ range, superadmin, all, onToggleAll }: { range: StatsRange; superadmin: boolean; all: boolean; onToggleAll: () => void }) {
  const api = useApi()
  const { data: z, error } = useStats(api.fetchStatsZpods, range, true, all)
  if (error && !z) return <Failed what="zPod statistics" />
  if (!z) return <Loading />


  return (
    <div className="space-y-4">
      <Excluded prefixes={z.excluded_prefixes} all={all} onToggle={onToggleAll} />
      <Grid className="sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Active now"
          color={BLUE}
          value={z.totals.active_now}
          unit="zPods"
          caption={`peak ${z.totals.active_peak} in range`}
          bar={{ value: z.totals.active_now, of: Math.max(1, z.totals.active_peak), pct: true, hint: `${z.totals.active_now} now, peak ${z.totals.active_peak} in range` }}
        />
        <StatTile
          label="Created"
          color={GREEN}
          value={z.totals.created}
          caption={`in range · ${(z.totals.created / Math.max(1, (Date.parse(z.end) - Date.parse(z.start)) / 86_400_000)).toFixed(1)} a day`}
          bar={{ value: 1, of: 1 }}
        />
        <StatTile
          label="Deleted"
          color={PEACH}
          value={z.totals.deleted}
          caption="of the created, in range"
          bar={{ value: z.totals.deleted, of: Math.max(1, z.totals.created), pct: true }}
        />
        <StatTile
          color={MAUVE}
          hint={<HintCard title="Lifetime of zPods deleted in range" rows={[{ label: "median", value: formatLifetime(z.lifetimes.median_seconds), color: MAUVE }, { label: "p90", value: formatLifetime(z.lifetimes.p90_seconds) }]} />}
          label="Median lifetime"
          value={formatLifetime(z.lifetimes.median_seconds)}
          caption={z.lifetimes.p90_seconds !== null ? `p90 ${formatLifetime(z.lifetimes.p90_seconds)}` : "no zPods deleted in range"}
          bar={z.lifetimes.median_seconds != null && z.lifetimes.p90_seconds ? { value: z.lifetimes.median_seconds, of: z.lifetimes.p90_seconds, label: "p90" } : undefined}
        />
      </Grid>
      <Grid className="lg:grid-cols-2">
        <StatPanel title="Concurrent zPods" hint={`peak per ${z.bucket}`}>
          <BucketBars rows={toRows(z.bucket, z.tz, z.buckets, (b) => ({ active: b.active_peak }))} series={[{ key: "active", label: "alive at peak", color: BLUE }]} fill />
        </StatPanel>
        <StatPanel title="How long deleted zPods lived" hint="deleted in range, creation to deletion">
          <BucketBars
            rows={z.lifetimes.histogram.map((h) => ({ tick: `lived ${h.label}`, label: `lived ${h.label}`, count: h.count }))}
            series={[{ key: "count", label: "zPods", color: MAUVE }]}
            height={200}
            fill
            valueLabels
          />
        </StatPanel>
      </Grid>
      {superadmin && <FleetUsage all={all} />}
      <Grid className="lg:grid-cols-3">
        <StatPanel title="By profile" hint="created in range">
          <RankBars
            items={z.by_profile.slice(0, 8).map((p) => ({
              key: p.key,
              label: <ProfileLink name={p.key} />,
              value: p.created,
              title: `${p.created} created in range, ${p.active} active now`,
            }))}
            empty="No zPods created in range"
            inline
          />
        </StatPanel>
      {z.breakdowns && (
        <>
          <StatPanel title="Top owners" hint="active zPods">
            <RankBars
              items={(z.by_owner ?? [])
                .filter((o) => o.active > 0)
                .slice(0, 8)
                .map((o) => ({ key: o.key, label: o.key, value: o.active, title: `${o.active} active, ${o.created} created in range` }))}
              color={MAUVE}
              empty="No active zPods"
              inline
            />
          </StatPanel>
          <StatPanel title="By endpoint" hint="active zPods">
            <RankBars
              items={(z.by_endpoint ?? []).map((ep) => ({
                key: ep.key,
                label: ep.key,
                value: ep.active,
                title: `${ep.active} active, ${ep.created} created in range`,
              }))}
              color={TEAL}
              empty="No active zPods"
              inline
            />
          </StatPanel>
        </>
      )}
      </Grid>
    </div>
  )
}

// --- Engine ---

/** Superadmins only: what the engine runs right now and its workers */
function useEngineLive(enabled: boolean) {
  const { fetchStatsEngineLive } = useApi()
  // Stamped when it arrives, for the workers' heartbeat age
  const [live, setLive] = useState<(StatsEngineLive & { at: number }) | null>(null)
  usePolling(() => {
    if (enabled)
      fetchStatsEngineLive()
        .then((l) => setLive({ ...l, at: Date.now() }))
        .catch(() => {})
  }, LIVE_REFRESH_SECONDS)
  useEffect(() => {
    let cancelled = false
    if (enabled)
      fetchStatsEngineLive()
        .then((l) => !cancelled && setLive({ ...l, at: Date.now() }))
        .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [enabled, fetchStatsEngineLive])
  return live
}

/** The runs in flight, the scheduled ones counted per flow, and the workers online; Prefect keeps
 *  every worker that ever ran, so the offline ones are only counted */
function LiveEngine({ live }: { live: StatsEngineLive & { at: number } }) {
  const active = live.runs.filter((r) => r.state !== "SCHEDULED")
  const scheduled = new Map<string, number>()
  for (const r of live.runs) if (r.state === "SCHEDULED") scheduled.set(r.flow, (scheduled.get(r.flow) ?? 0) + 1)
  const online = live.workers.filter((w) => w.status === "ONLINE")
  const offline = live.workers.filter((w) => w.status !== "ONLINE")
  const ago = (ts: string) => formatDuration((live.at - parseUtc(ts).getTime()) / 1000)

  return (
    <div className="space-y-3">
      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing running.</p>
      ) : (
        <div className="space-y-1">
          {active.map((r) => (
            <div key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-baseline gap-2 text-xs">
              <StatHint className="truncate font-mono" hint={<HintCard title={<span className="font-mono">{r.name}</span>} rows={[{ label: "flow", value: r.flow }, { label: "state", value: r.state.toLowerCase() }]} />}>
                {r.name}
              </StatHint>
              <span className="text-[#89b4fa]">{r.state.toLowerCase()}</span>
              <span className="text-right font-mono tabular-nums text-muted-foreground">{dur(r.elapsed_seconds)}</span>
            </div>
          ))}
        </div>
      )}
      {scheduled.size > 0 && (
        <p className="text-xs text-muted-foreground">
          Scheduled:{" "}
          {[...scheduled].map(([flow, n], i) => (
            <span key={flow}>
              {i > 0 && ", "}
              <span className="font-medium tabular-nums text-foreground">{n}</span> <span className="font-mono">{flow}</span>
            </span>
          ))}
        </p>
      )}
      <div className="space-y-1 border-t pt-2">
        {online.length === 0 && <p className="text-xs text-[#f38ba8]">No worker online.</p>}
        {online.map((w) => (
          <div key={`${w.pool}/${w.name}`} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#a6e3a1]" />
              <StatHint className="truncate font-mono" hint={w.name}>
                {w.pool}
              </StatHint>
            </span>
            {w.last_heartbeat && <span className="shrink-0 text-muted-foreground">heartbeat {ago(w.last_heartbeat)} ago</span>}
          </div>
        ))}
        {offline.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {offline.length} offline worker{offline.length === 1 ? "" : "s"} left over
          </p>
        )}
      </div>
    </div>
  )
}

/** A component's medians added up: deploy, postscripts and, when the API counts it, config scripts */
const compTotal = (c: StatsComponentTiming) => (c.deploy_p50_seconds ?? 0) + (c.postscripts_p50_seconds ?? 0) + (c.config_scripts_p50_seconds ?? 0)

/** A component's deploy, postscripts and config scripts times as p10–p90 ranges with the median, for the row's hover card */
function DeployRange({ c }: { c: StatsComponentTiming }) {
  const max = Math.max(1, c.deploy_p90_seconds ?? 0, c.postscripts_p90_seconds ?? 0, c.config_scripts_p90_seconds ?? 0)
  const strip = (label: string, color: string, p10?: number | null, p50?: number | null, p90?: number | null) => (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
          {label}
        </span>
        <span className="font-mono tabular-nums">median {dur(p50 ?? null)}</span>
      </div>
      {p50 == null ? (
        <p className="text-muted-foreground">no run</p>
      ) : (
        <>
          <div className="relative h-2.5 rounded-full bg-[#313244]">
            <div
              className="absolute top-0 h-full rounded-full"
              style={{ left: `${((p10 ?? p50) / max) * 100}%`, width: `${Math.max(1, (((p90 ?? p50) - (p10 ?? p50)) / max) * 100)}%`, backgroundColor: `${color}66` }}
            />
            <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#11111b]" style={{ left: `${(p50 / max) * 100}%`, backgroundColor: color }} />
          </div>
          <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
            <span>p10 {dur(p10 ?? null)}</span>
            <span>p90 {dur(p90 ?? null)}</span>
          </div>
        </>
      )}
    </div>
  )
  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex items-baseline justify-between">
        <span className="font-mono font-medium">{c.component_uid}</span>
        <span className="text-muted-foreground">{c.deploys} deploys</span>
      </div>
      {strip("deploy", BLUE, c.deploy_p10_seconds, c.deploy_p50_seconds, c.deploy_p90_seconds)}
      {strip("postscripts", MAUVE, c.postscripts_p10_seconds, c.postscripts_p50_seconds, c.postscripts_p90_seconds)}
      {c.config_scripts_p50_seconds !== undefined && strip("config scripts", PEACH, c.config_scripts_p10_seconds, c.config_scripts_p50_seconds, c.config_scripts_p90_seconds)}
      <div className="border-t border-[#313244] pt-1.5 text-muted-foreground">
        total, median <span className="font-mono text-foreground">{dur(compTotal(c))}</span>
      </div>
    </div>
  )
}

/** The latest failed runs; a superadmin dismisses one or all (Prefect tag "dismissed"), anyone shows the dismissed ones */
function LatestFailures({ e, all: includeAll, onChanged }: { e: StatsEngine; all: boolean; onChanged: () => void }) {
  const { dismissEngineFailure, dismissAllEngineFailures } = useApi()
  const superadmin = !!useAuthStore((st) => st.user?.superadmin)
  const [showDismissed, setShowDismissed] = useState(false)
  const [busy, setBusy] = useState(false)
  const all = e.top_failures ?? []
  const open = all.filter((f) => !f.dismissed)
  const dismissedCount = all.length - open.length
  // a grouped line covers count runs: the note compares runs, not lines
  const openShown = open.reduce((n, f) => n + (f.count ?? 1), 0)
  const shown = showDismissed ? all : open
  const dismiss = async (ids: string[], sameFlow = false) => {
    const group = sameFlow ? { range: e.range, tz: e.tz, all: includeAll } : undefined
    setBusy(true)
    let failed = 0
    for (const id of ids) await dismissEngineFailure(id, group).catch(() => failed++)
    setBusy(false)
    if (failed) toast.error(`${failed} not dismissed`, { description: "The engine could not be reached." })
    else toast.success(sameFlow ? "Failures dismissed" : ids.length === 1 ? "Failure dismissed" : `${ids.length} failures dismissed`)
    onChanged()
  }
  // newer APIs count every open failure in range and dismiss them in one call
  const openTotal = e.open_failures ?? null
  const dismissAll = async () => {
    if (openTotal === null) return dismiss(open.flatMap((f) => (f.id ? [f.id] : [])))
    setBusy(true)
    try {
      const n = await dismissAllEngineFailures(e.range, e.tz, includeAll)
      toast.success(`${n} failure${n === 1 ? "" : "s"} dismissed`)
    } catch (err) {
      toast.error("Not dismissed", { description: apiErrorDetail(err) })
    } finally {
      setBusy(false)
    }
    onChanged()
  }
  return (
    <StatPanel
      title="Latest failures"
      hint={`daily history kept ${e.daily_days} days`}
      actions={
        superadmin &&
        open.some((f) => f.id) && (
          <button type="button" disabled={busy} onClick={dismissAll} className="text-xs font-medium text-[#89b4fa] hover:underline disabled:opacity-50">
            {openTotal !== null ? `Dismiss all ${openTotal}` : "Dismiss all"}
          </button>
        )
      }
    >
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{all.length ? "No failures since the last dismiss · new failures show again" : "No failed runs in range."}</p>
      ) : (
        <div className="space-y-2">
          {shown.map((f, i) => (
            <div key={f.id ?? i} className={cn("border-l-2 pl-2.5 text-xs", f.dismissed ? "border-[#585b70] opacity-60" : "border-[#f38ba8]")}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-mono font-medium">
                  {f.name}
                  {(f.count ?? 1) > 1 && (
                    <span className="ml-2 font-sans font-semibold text-[#f38ba8]">
                      {f.count}× since {f.first_at ? formatDateTime(f.first_at) : "?"}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="text-muted-foreground">{formatDateTime(f.at)}</span>
                  {superadmin && f.id && !f.dismissed && (
                    <button type="button" disabled={busy} onClick={() => dismiss([f.id!], (f.count ?? 1) > 1)} className="font-medium text-[#89b4fa] hover:underline disabled:opacity-50">
                      {(f.count ?? 1) > 1 ? `Dismiss ${f.count}` : "Dismiss"}
                    </button>
                  )}
                  {f.dismissed && <span className="text-muted-foreground">dismissed</span>}
                </span>
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">{f.flow}</div>
              <StatHint className="block" hint={<pre className="whitespace-pre-wrap font-mono text-[11px]">{f.message}</pre>}>
                <div className="line-clamp-2 text-muted-foreground">{f.message}</div>
              </StatHint>
            </div>
          ))}
        </div>
      )}
      {openTotal !== null && openTotal > openShown && (
        <p className="mt-2 text-xs text-muted-foreground">
          {openShown} of {openTotal} open failures shown, newest first
        </p>
      )}
      {dismissedCount > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {dismissedCount} dismissed ·{" "}
          <button type="button" onClick={() => setShowDismissed(!showDismissed)} className="font-medium text-[#89b4fa] hover:underline">
            {showDismissed ? "Hide dismissed" : "Show dismissed"}
          </button>
        </p>
      )}
    </StatPanel>
  )
}

function EngineTab({ range, superadmin, all, onToggleAll }: { range: StatsRange; superadmin: boolean; all: boolean; onToggleAll: () => void }) {
  const api = useApi()
  const { data: e, error, reload } = useStats(api.fetchStatsEngine, range, true, all)
  const components = useStats(api.fetchStatsEngineComponents, range, true, all)
  const live = useEngineLive(superadmin)
  const prefect = usePrefectUi()

  if (error && !e) return <Failed what="engine statistics" />
  if (!e) return <Loading />

  const deploy = e.flows.find((f) => f.flow === "zpod_deploy")
  const destroy = e.flows.find((f) => f.flow === "zpod_destroy")
  const failedRuns = e.flows.reduce((a, f) => a + f.failed + f.crashed, 0)
  const comps = components.data?.components ?? []
  const maxComp = Math.max(1, ...comps.map(compTotal))
  // older APIs leave config scripts out: no column, no segment
  const hasCfg = comps.some((c) => c.config_scripts_p50_seconds !== undefined)
  const online = live?.workers.filter((w) => w.status === "ONLINE").length ?? 0
  const active = live?.runs.filter((r) => r.state !== "SCHEDULED").length ?? 0

  return (
    <div className="space-y-4">
      <Excluded prefixes={e.excluded_prefixes} all={all} onToggle={onToggleAll} />
      {!e.prefect_reachable && <Unreachable />}
      <Grid className="sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Success rate"
          color={GREEN}
          value={e.success_rate === null ? "—" : Math.round(e.success_rate)}
          unit={e.success_rate === null ? undefined : "%"}
          caption={`${e.flows.reduce((a, f) => a + f.completed, 0)} of ${e.flows.reduce((a, f) => a + f.completed + f.failed + f.crashed, 0)} runs in range · ${failedRuns} failed`}
          bar={e.success_rate === null ? undefined : { value: e.success_rate, of: 100, pct: true }}
        />
        <StatTile
          label="Deploy p50 / p90"
          color={BLUE}
          value={
            <>
              {dur(deploy?.p50_seconds ?? null)}
              <span className="text-base font-medium text-muted-foreground"> / {dur(deploy?.p90_seconds ?? null)}</span>
            </>
          }
          caption={deploy ? `zpod_deploy, all profiles · ${flowTotal(deploy)} runs` : "no deploys in range"}
          bar={deploy?.p50_seconds && deploy.p90_seconds ? { value: deploy.p50_seconds, of: deploy.p90_seconds, label: "p50" } : undefined}
        />
        <StatTile
          label="Destroy p50"
          color={PEACH}
          value={dur(destroy?.p50_seconds ?? null)}
          caption={destroy ? `p90 ${dur(destroy.p90_seconds)} · ${flowTotal(destroy)} runs` : "no destroys in range"}
          bar={destroy?.p50_seconds && destroy.p90_seconds ? { value: destroy.p50_seconds, of: destroy.p90_seconds } : undefined}
        />
        {superadmin ? (
          <StatTile
            label="Running now"
            action={
              prefect.dashboard && (
                <a href={prefect.dashboard} target="_blank" rel="noreferrer" className="text-xs text-[#89b4fa] hover:underline" data-hint="zPodEngine runs on Prefect: its UI, in a new tab">
                  Prefect UI ↗
                </a>
              )
            }
            color={MAUVE}
            value={live ? active : "…"}
            unit={live ? "flows" : undefined}
            caption={live ? `${online} worker${online === 1 ? "" : "s"} online` : undefined}
            bar={live ? { value: active, of: Math.max(1, live.runs.length), label: `${active}/${live.runs.length}` } : undefined}
          />
        ) : (
          <StatTile label="Flows" color={MAUVE} value={e.flows.length} caption="with runs in range" />
        )}
      </Grid>
      <Grid className="lg:grid-cols-2">
        <StatPanel title="Flow runs by final state" hint={`per ${e.bucket}`}>
          <BucketBars rows={toRows(e.bucket, e.tz, e.buckets, engineRow)} series={FLOW_SERIES} stacked fill />
        </StatPanel>
        <StatPanel title="Runs per flow" hint="in range">
          {e.flows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No runs in range</p>
          ) : (
            <div className="space-y-3.5">
              {e.flows.map((f) => {
                const total = Math.max(1, flowTotal(f))
                const bad = f.failed + f.crashed
                return (
                  <StatHint
                    key={f.flow}
                    className="grid grid-cols-[10rem_minmax(0,1fr)_3rem] items-center gap-3 text-[13px]"
                    hint={
                      <HintCard
                        title={<span className="font-mono">{f.flow}</span>}
                        rows={[
                          { label: "completed", value: f.completed, color: GREEN },
                          { label: "failed", value: f.failed, color: RED },
                          { label: "crashed", value: f.crashed, color: MAROON },
                          { label: "cancelled", value: f.cancelled, color: "#7f849c" },
                          { label: "p50 · p90 (completed)", value: `${dur(f.p50_seconds)} · ${dur(f.p90_seconds)}` },
                        ]}
                      />
                    }
                  >
                    <span className="truncate font-mono text-xs">{f.flow}</span>
                    <span className="flex h-1.5 overflow-hidden rounded-full bg-[#45475a]">
                      <span style={{ width: `${(f.completed / total) * 100}%`, backgroundColor: GREEN }} />
                      <span style={{ width: `${(bad / total) * 100}%`, backgroundColor: RED }} />
                      <span style={{ width: `${(f.cancelled / total) * 100}%`, backgroundColor: "#7f849c" }} />
                    </span>
                    <span className="text-right tabular-nums text-[#a6adc8]">{flowTotal(f)}</span>
                  </StatHint>
                )
              })}
            </div>
          )}
        </StatPanel>
      </Grid>
      <StatPanel title="Component deploy times" hint="from the activity log, slowest first">
        {!components.data ? (
          components.error ? <p className="text-sm text-muted-foreground">Could not load the component timings.</p> : <Skeleton className="h-32" />
        ) : comps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No component deployed in range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 text-left font-medium">Component</th>
                  <th className="px-2 text-right font-medium">Deploys</th>
                  <th className="px-2 text-right font-medium">Deploy p50 / p90</th>
                  <th className="px-2 text-right font-medium">Postscripts p50 / p90</th>
                  {hasCfg && <th className="px-2 text-right font-medium">Config scripts p50 / p90</th>}
                  <th className="w-[30%] min-w-[140px] pl-3 text-left font-medium">
                    <span className="inline-flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: BLUE }} />
                        deploy
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: MAUVE }} />
                        postscripts
                      </span>
                      {hasCfg && (
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: PEACH }} />
                          config scripts
                        </span>
                      )}
                      <span>p50</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {comps.map((c) => (
                  <HoverCard key={c.component_uid} openDelay={250} closeDelay={50}>
                    <HoverCardTrigger asChild>
                  <tr className="cursor-default border-b border-border/50 last:border-0 hover:bg-accent/20">
                    <td className="py-2.5 pr-3 font-mono text-xs">{c.component_uid}</td>
                    <td className="px-2 text-right tabular-nums">{c.deploys}</td>
                    <td className="whitespace-nowrap px-2 text-right font-mono text-xs tabular-nums">
                      {dur(c.deploy_p50_seconds)} <span className="text-muted-foreground">/ {dur(c.deploy_p90_seconds)}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 text-right font-mono text-xs tabular-nums">
                      {dur(c.postscripts_p50_seconds)} <span className="text-muted-foreground">/ {dur(c.postscripts_p90_seconds)}</span>
                    </td>
                    {hasCfg && (
                      <td className="whitespace-nowrap px-2 text-right font-mono text-xs tabular-nums">
                        {dur(c.config_scripts_p50_seconds ?? null)} <span className="text-muted-foreground">/ {dur(c.config_scripts_p90_seconds ?? null)}</span>
                      </td>
                    )}
                    <td className="pl-3">
                      <div className="flex h-2 gap-0.5">
                        <div className="rounded-l-sm" style={{ width: `${((c.deploy_p50_seconds ?? 0) / maxComp) * 100}%`, backgroundColor: BLUE }} />
                        <div className={cn(!c.config_scripts_p50_seconds && "rounded-r-sm")} style={{ width: `${((c.postscripts_p50_seconds ?? 0) / maxComp) * 100}%`, backgroundColor: MAUVE }} />
                        {!!c.config_scripts_p50_seconds && <div className="rounded-r-sm" style={{ width: `${(c.config_scripts_p50_seconds / maxComp) * 100}%`, backgroundColor: PEACH }} />}
                      </div>
                    </td>
                  </tr>
                    </HoverCardTrigger>
                    <HoverCardContent side="top" align="start" className="min-w-80 p-3">
                      <DeployRange c={c} />
                    </HoverCardContent>
                  </HoverCard>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StatPanel>
      {superadmin && (
        <>
          <LatestFailures e={e} all={all} onChanged={reload} />
          <StatPanel title="Running now" hint="refreshed every 10 s">
            {!live ? (
              <Skeleton className="h-20" />
            ) : !live.prefect_reachable ? (
              <p className="text-sm text-[#f9e2af]">The engine could not be reached.</p>
            ) : (
              <LiveEngine live={live} />
            )}
          </StatPanel>
        </>
      )}
    </div>
  )
}

// --- Endpoints: how full each endpoint has been over the range; its live figures on the Endpoints page ---

const pctOf = (v: number | null, of: number | null) => (v == null || !of ? null : (v / of) * 100)

type Sample = EndpointUsageHistory["samples"][number]

/** The cluster's memory as the zPod Usage breakdown draws it: allocated to its powered-on VMs,
 *  consumed (active = demand), and what the hosts took back */
function EndpointMemoryBreakdown({ h }: { h: EndpointUsageHistory }) {
  const samples = h.samples
    .filter((x) => x.mem_consumed_mb != null)
    .map((x) => ({
      ...x,
      vmem_mb: x.vram_alloc_mb ?? x.mem_consumed_mb!,
      mem_host_mb: x.mem_consumed_mb!,
      mem_guest_mb: x.mem_demand_mb,
      mem_balloon_mb: x.mem_balloon_mb ?? undefined,
      mem_swapped_mb: x.mem_swapped_mb ?? undefined,
      mem_compressed_mb: x.mem_compressed_mb ?? undefined,
      mem_tps_saved_mb: x.mem_tps_saved_mb ?? undefined,
    }))
  if (!samples.length) return null
  return (
    <HoverCard openDelay={200}>
      <HoverCardTrigger asChild>
        <button type="button" className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-accent/40">
          <AreaChartIcon className="h-3.5 w-3.5" />
          Breakdown
        </button>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="end" className="p-3">
        <MemoryBreakdown samples={samples} resolution={h.resolution} />
      </HoverCardContent>
    </HoverCard>
  )
}

function EndpointTrend({ endpoint, range }: { endpoint: { id: number; name: string }; range: StatsRange }) {
  const { fetchEndpointUsageHistory } = useApi()
  const [h, setH] = useState<EndpointUsageHistory | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetchEndpointUsageHistory(endpoint.id, range)
      .then((x) => !cancelled && setH(x))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [fetchEndpointUsageHistory, endpoint.id, range])
  return (
    <StatPanel
      title={endpoint.name}
      hint={h ? `% of capacity, ${resolutionLabel(h.resolution)}` : undefined}
      actions={
        <Link to={`/endpoints/${endpoint.id}?tab=usage`} className="text-xs text-[#89b4fa] hover:underline">
          Usage →
        </Link>
      }
    >
      {h ? (
        h.samples.length ? (
          <div className="grid gap-4 md:grid-cols-3">
            {(
              [
                {
                  label: "CPU",
                  series: [
                    { key: "used", label: "used", color: MAUVE },
                    { key: "demand", label: "demand", color: MAUVE, faint: true },
                  ],
                  value: (x: Sample, k: string) => pctOf(k === "used" ? x.cpu_used_mhz : x.cpu_demand_mhz, x.cpu_capacity_mhz),
                },
                {
                  label: "Memory consumed",
                  series: [
                    { key: "consumed", label: "consumed", color: TEAL },
                    { key: "demand", label: "demand", color: TEAL, faint: true },
                  ],
                  value: (x: Sample, k: string) => pctOf(k === "consumed" ? x.mem_consumed_mb : x.mem_demand_mb, x.mem_capacity_mb),
                  extra: (x: Sample) => {
                    const rec = reclaimedMb(x)
                    return [
                      ...(rec > 0 ? [{ label: "reclaimed (balloon, compressed, swapped)", value: formatGb(rec / 1024), color: PEACH }] : []),
                      ...(x.mem_tps_saved_mb ? [{ label: "saved by TPS", value: formatGb(x.mem_tps_saved_mb / 1024), color: "#89b4fa" }] : []),
                    ]
                  },
                  breakdown: true,
                },
                {
                  label: "Datastore",
                  series: [
                    { key: "used", label: "used", color: PEACH },
                    { key: "prov", label: "provisioned", color: PEACH, faint: true },
                  ],
                  value: (x: Sample, k: string) => pctOf(k === "used" ? x.ds_used_gb : x.ds_provisioned_gb, x.ds_capacity_gb),
                },
              ] as { label: string; series: LineSeries[]; value: (x: Sample, k: string) => number | null; extra?: (x: Sample) => TooltipRow[]; breakdown?: boolean }[]
            ).map((c) => (
              <div key={c.label} className="rounded-lg bg-[#1e1e2e] p-3.5">
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-sm font-semibold">{c.label}</span>
                  {c.series.length > 1 && (
                    <span className="flex gap-2 text-[11px] text-muted-foreground">
                      {c.series.map((s) => (
                        <span key={s.key} className="inline-flex items-center gap-1">
                          <span className="h-0.5 w-3 rounded" style={s.faint ? { borderTop: `1px dashed ${s.color}` } : { backgroundColor: s.color }} />
                          {s.label}
                        </span>
                      ))}
                    </span>
                  )}
                  {c.breakdown && <EndpointMemoryBreakdown h={h} />}
                </div>
                <TimeLines
                  samples={h.samples}
                  resolution={h.resolution}
                  series={c.series}
                  value={c.value}
                  extra={c.extra}
                  format={(v) => `${Math.round(v)}%`}
                  tick={(v) => `${Math.round(v)}`}
                  // demand and thin provisioning can run past capacity
                  yMax={Math.max(100, ...h.samples.flatMap((x) => c.series.map((s) => c.value(x, s.key) ?? 0)))}
                  reference={{ value: 80, label: "80%" }}
                  height={150}
                  legend={false}
                  fill
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No usage sampled in range.</p>
        )
      ) : failed ? (
        <p className="text-sm text-muted-foreground">Could not load the usage history.</p>
      ) : (
        <Skeleton className="h-[190px]" />
      )}
    </StatPanel>
  )
}

function EndpointsTab({ range }: { range: StatsRange }) {
  const { fetchEndpoints } = useApi()
  const [endpoints, setEndpoints] = useState<{ id: number; name: string }[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetchEndpoints()
      .then((eps) => !cancelled && setEndpoints(eps.map((e) => ({ id: e.id, name: e.name })).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [fetchEndpoints])

  if (failed) return <Failed what="endpoints" />
  if (!endpoints) return <Loading />
  if (endpoints.length === 0) return <p className="text-sm text-muted-foreground">No endpoint yet.</p>
  return (
    <Grid>
      {endpoints.map((e) => (
        <EndpointTrend key={e.id} endpoint={e} range={range} />
      ))}
    </Grid>
  )
}

// --- Page ---

export function MetricsPage() {
  const { user } = useAuthStore()
  // the Endpoints tab reads vCenter usage: superadmins only, as on the Endpoints page
  const tabs = user?.superadmin ? TABS : TABS.filter((t) => t.key !== "endpoints")
  const [tab, setTab] = useTabParam(tabs)
  const [range, setRange] = useState<StatsRange>(loadStatsRange)
  const [all, setAll] = useState(loadStatsAll)
  const toggleAll = () => {
    setAll(!all)
    saveStatsAll(!all)
  }

  const changeRange = (r: StatsRange) => {
    setRange(r)
    saveStatsRange(r)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <BarChart3 className="h-6 w-6" />
          Metrics
        </h1>
        <RangeToggle value={range} onChange={changeRange} />
      </div>
      <PageTabs tabs={tabs} value={tab} onChange={setTab} label="Metrics" />
      {tab === "overview" && <OverviewTab range={range} all={all} onToggleAll={toggleAll} />}
      {tab === "zpods" && <ZpodsTab range={range} superadmin={!!user?.superadmin} all={all} onToggleAll={toggleAll} />}
      {tab === "engine" && <EngineTab range={range} superadmin={!!user?.superadmin} all={all} onToggleAll={toggleAll} />}
      {tab === "endpoints" && <EndpointsTab range={range} />}
    </div>
  )
}
