import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { ExternalLink } from "lucide-react"
import { useAuthStore } from "@/stores/auth-store"
import { usePreferencesStore } from "@/stores/preferences-store"
import { useStats } from "@/hooks/use-stats"
import { HintCard } from "@/components/stats/stat-hint"
import { usePrefectUi } from "@/lib/prefect"
import { formatDateTime } from "@/lib/utils"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import type { StatsEngine, StatsOverview, StatsRange } from "@/types"
import { Skeleton } from "@/components/ui/skeleton"
import { RangeToggle } from "@/components/stats/range-toggle"
import { StatTile } from "@/components/stats/stat-tile"
import { formatLifetime, loadStatsRange, saveStatsRange } from "@/lib/stats"

const BLUE = "#89b4fa"
const PEACH = "#fab387"
const RED = "#f38ba8"
const MAUVE = "#cba6f7"
const GREEN = "#a6e3a1"

/** The deploy failures tile's hover card: each failed deploy, linked to its Prefect run when a Prefect UI is set */
function DeployFailures({ engine, count }: { engine: StatsEngine | null; count: number }) {
  const prefect = usePrefectUi()
  const failed = (engine?.top_failures ?? []).filter((f) => f.flow === "zpod_deploy")
  if (!engine) return <span>{count} failed deploys in range</span>
  if (!failed.length) return <span>No failed deploy among the latest failures</span>
  return (
    <div className="w-80 space-y-1.5">
      <div className="font-medium">Failed deploys · latest</div>
      {failed.map((f) => {
        const url = prefect.run(f.id)
        return (
          <div key={f.id ?? f.at} className={f.dismissed ? "opacity-60" : undefined}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-mono">{f.name}</span>
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[#89b4fa] hover:underline">
                  Prefect <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {f.profile ?? "—"} · {formatDateTime(f.at)}
              {f.dismissed ? " · dismissed" : ""}
            </div>
            <div className="line-clamp-2 text-[11px] text-muted-foreground">{f.message}</div>
          </div>
        )
      })}
    </div>
  )
}
/** The API caches /stats for 60 s, so polling faster shows nothing new */
const REFRESH_SECONDS = 60


/** The Factory page's instance statistics: five tiles over a 7d / 30d / 12m range */
export function InstanceStats() {
  const { fetchStatsOverview, fetchStatsEngine } = useApi()
  const navigate = useNavigate()
  const superadmin = !!useAuthStore((st) => st.user?.superadmin)
  const [range, setRange] = useState<StatsRange>(loadStatsRange)
  const [stats, setStats] = useState<StatsOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const tz = usePreferencesStore((st) => st.timeZone) === "utc" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone

  const load = useCallback(async () => {
    try {
      setStats(await fetchStatsOverview(range, tz))
      setError(null)
    } catch {
      setError("Could not load the statistics")
    }
  }, [fetchStatsOverview, range, tz])

  useEffect(() => {
    load()
  }, [load])
  usePolling(load, REFRESH_SECONDS)

  const changeRange = (r: StatsRange) => {
    setRange(r)
    setStats((s) => (s?.range === r ? s : null))
    saveStatsRange(r)
  }

  const current = stats?.range === range ? stats : null
  // superadmins: the failed runs behind the deploy failures tile
  const engine = useStats(fetchStatsEngine, range, superadmin)
  // null when the engine (Prefect) could not be reached
  const runs = current?.deploy_runs ?? null
  const failed = current?.deploy_failed ?? null
  const failCaption =
    runs === null || failed === null
      ? "engine unreachable"
      : runs
        ? `${failed} of ${runs} deploys · ${(100 - (failed / runs) * 100).toFixed(0)}% succeeded`
        : "no deploys in range"

  return (
    <section className="space-y-3" aria-labelledby="instance-stats-title">
      <div className="flex items-center gap-3">
        <h2 id="instance-stats-title" className="text-xs font-semibold uppercase tracking-[0.08em] text-[#a6adc8]">
          This instance · {range === "12m" ? "last 12 months" : `last ${range.replace("d", " days")}`}
        </h2>
        <div className="h-px flex-1 bg-border" />
        <RangeToggle value={range} onChange={changeRange} />
      </div>

      {error && !current ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">{error}</p>
      ) : !current ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[134px] rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="Active zPods"
            color={BLUE}
            value={current.active_now}
            caption={`peak ${current.active_peak} in range`}
            action={<span className="text-xs text-[#89b4fa]">open list →</span>}
            onClick={() => navigate("/zpods?status=ACTIVE")}
            bar={{ value: current.active_now, of: Math.max(1, current.active_peak) }}
          />

          <StatTile
            label="Created / deleted"
            color="#cdd6f4"
            hint={<HintCard title="zPods in range" rows={[{ label: "created", value: current.created, color: GREEN }, { label: "deleted", value: current.deleted, color: PEACH }]} />}
            value={current.created}
            unit={`/ ${current.deleted}`}
            caption={`${(current.created / Math.max(1, (Date.parse(current.end) - Date.parse(current.start)) / 86_400_000)).toFixed(1)} created a day`}
            meter={
              <div className="flex h-1.5 gap-0.5">
                <span className="rounded-l-full" style={{ flex: Math.max(current.created, 0.01), backgroundColor: GREEN }} />
                <span className="rounded-r-full" style={{ flex: Math.max(current.deleted, 0.01), backgroundColor: PEACH }} />
              </div>
            }
          />

          <StatTile
            label="Deploy failures"
            color={RED}
            value={failed ?? "—"}
            caption={failCaption}
            action={superadmin && failed ? <span className="text-xs text-[#89b4fa]">hover: list</span> : undefined}
            hint={superadmin && failed ? <DeployFailures engine={engine.data} count={failed} /> : undefined}
            bar={runs ? { value: failed ?? 0, of: runs } : undefined}
          />

          <StatTile
            label="Median zPod lifetime"
            color={MAUVE}
            value={formatLifetime(current.lifetime_median_seconds)}
            caption={current.lifetime_p90_seconds !== null ? `p90 ${formatLifetime(current.lifetime_p90_seconds)}` : "zPods deleted in range"}
            bar={current.lifetime_median_seconds != null && current.lifetime_p90_seconds ? { value: current.lifetime_median_seconds, of: current.lifetime_p90_seconds } : undefined}
          />
        </div>
      )}
    </section>
  )
}
