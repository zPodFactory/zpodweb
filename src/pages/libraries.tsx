import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { RefreshCw } from "lucide-react"
import { StatusBadge } from "@/components/status-badge"
import { timeAgo } from "@/lib/zpod-utils"
import { useAuthStore } from "@/stores/auth-store"
import type { ComponentFull, Library } from "@/types"
import { apiErrorDetail, cn, formatDateTime } from "@/lib/utils"
import { useNavigate } from "react-router"
import type { LibraryState } from "@/types"
import { StatTile } from "@/components/stats/stat-tile"
import { HintTree, TreeConnector, TreeTrunk } from "@/components/tree-trunk"
import { StatHint } from "@/components/stats/stat-hint"
import { formatGb } from "@/lib/stats"
import { newerVersions } from "@/lib/versions"
import { useBroadcomToken } from "@/hooks/use-broadcom-token"

/** The library's commit and, when behind, the remote's newest, as GitHub's commit list draws them */
function GitCommits({ st, gitUrl }: { st: LibraryState; gitUrl: string }) {
  const base = /^https:\/\/github\.com\//.test(gitUrl) ? gitUrl.replace(/\.git$/, "").replace(/\/$/, "") : null
  const behind = st.behind ?? 0
  type Row = { sha: string; message: string | null; at: string | null; author?: string | null; badge?: { text: string; color: string }; more: number }
  const NOT_PULLED = { text: "not pulled", color: "#f9e2af" }
  const CURRENT = { text: "current", color: "#a6e3a1" }
  let rows: Row[]
  if (st.commits?.length) {
    const notPulled = st.commits.filter((c) => !c.pulled).length
    rows = st.commits.map((c, i) => ({
      ...c,
      badge: !c.pulled ? NOT_PULLED : c.sha === st.commit_sha ? CURRENT : undefined,
      // more not-pulled commits than the API lists: said on the oldest listed one
      more: i === notPulled - 1 ? behind - notPulled : 0,
    }))
  } else {
    // older API: the current commit and the newest not pulled
    rows = [
      ...(behind && st.remote_sha ? [{ sha: st.remote_sha, message: st.remote_message ?? null, at: st.remote_at ?? null, badge: NOT_PULLED, more: behind - 1 }] : []),
      { sha: st.commit_sha!, message: st.commit_message, at: st.commit_at, badge: CURRENT, more: 0 },
    ]
  }
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted-foreground">
        {st.behind == null ? (
          <span data-hint="The git fetch failed">remote unknown</span>
        ) : behind ? (
          <span className="font-semibold text-[#f9e2af]">
            {behind} commit{behind === 1 ? "" : "s"} behind · resync to pull
          </span>
        ) : (
          <span className="font-semibold text-[#a6e3a1]">up to date</span>
        )}
        {st.last_resync && <span>resynced {timeAgo(st.last_resync)}</span>}
      </div>
      <div className="mt-1 pl-2.5">
        {rows.map((r, i) => (
          <div key={r.sha} className="flex min-h-[28px] items-center gap-0 text-sm">
            <TreeTrunk first={i === 0} last={i === rows.length - 1} />
            <TreeConnector />
            {base ? (
              <a href={`${base}/commit/${r.sha}`} target="_blank" rel="noreferrer" data-hint={`${r.sha}\nOpen on GitHub`} className="ml-1.5 shrink-0 font-mono text-xs text-[#89b4fa] hover:underline">
                {r.sha.slice(0, 7)}
              </a>
            ) : (
              <span data-hint={r.sha} className="ml-1.5 shrink-0 font-mono text-xs text-zinc-400">
                {r.sha.slice(0, 7)}
              </span>
            )}
            <span className={cn("ml-2 truncate", r.badge ? "text-zinc-300" : "text-zinc-500")}>{r.message || "(no message)"}</span>
            {r.more > 0 && <span className="ml-1.5 shrink-0 text-xs text-zinc-500">+{r.more} older</span>}
            <span className="ml-auto flex shrink-0 items-center gap-2 pl-3">
              {r.at && (
                <span className="text-xs text-zinc-500" data-hint={`${formatDateTime(r.at)}${r.author ? `\nby ${r.author}` : ""}`}>
                  {timeAgo(r.at)}
                </span>
              )}
              {r.badge && (
                <span className="rounded border px-1.5 text-[10px] font-medium" style={{ color: r.badge.color, borderColor: `${r.badge.color}4d`, backgroundColor: `${r.badge.color}26` }}>
                  {r.badge.text}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** A library's figures: git state, enabled of available, on disk, deploys, failed downloads, newer versions */
function LibraryStats({
  st,
  comps,
  onEnable,
  superadmin,
  tokenSet,
  totalGb,
  maxDeploys,
  live,
  gitUrl,
}: {
  st: LibraryState | undefined
  /** The library's git URL: commits link to it on GitHub */
  gitUrl: string
  comps: ComponentFull[]
  /** false when the enable failed */
  onEnable: (c: ComponentFull) => Promise<boolean>
  superadmin: boolean
  /** zpodfactory_broadcom_download_token set: null when not known */
  tokenSet: boolean | null
  totalGb: number
  maxDeploys: number
  /** resynced from this page: the enabled / available figure pops as it changes */
  live: boolean
}) {
  // newer-version rows fading out after Enable, until the reload drops them
  const [leaving, setLeaving] = useState<Set<number>>(new Set())
  if (!st) return null
  const byType = new Map<string, number>()
  for (const c of comps) if (c.status !== "DELETED") byType.set(c.component_name, (byType.get(c.component_name) ?? 0) + 1)
  const largest = comps.filter((c) => c.file_size_bytes).sort((a, b) => (b.file_size_bytes ?? 0) - (a.file_size_bytes ?? 0)).slice(0, 5)
  const newer = newerVersions(comps, st.name, tokenSet)
  const stat = (label: string, value: React.ReactNode, color: string, bar: number, hint?: React.ReactNode) => (
    <div className="min-w-0 space-y-1.5 rounded-xl bg-background p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums leading-tight" style={{ color }}>
        {hint ? <StatHint hint={hint}>{value}</StatHint> : value}
      </div>
      <div className="h-1 rounded-full bg-[#45475a]">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, bar * 100))}%`, backgroundColor: color }} />
      </div>
    </div>
  )
  return (
    <div className="space-y-3">
      {st.commit_sha && <GitCommits st={st} gitUrl={gitUrl} />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat(
          "Enabled / available",
          <Link to={`/components?library=${encodeURIComponent(st.name)}`} className="hover:underline">
            <span key={st.enabled} className={live ? "inline-block duration-500 animate-in zoom-in-150 fade-in" : undefined}>
              {st.enabled}
            </span>{" "}
            / {st.available}
          </Link>,
          "#89b4fa",
          st.enabled / Math.max(1, st.available),
          <HintTree title={`${st.name} · by type`} items={[...byType].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: k, value: v }))} />,
        )}
        {stat(
          "On disk",
          formatGb(st.on_disk_gb),
          "#a6e3a1",
          st.on_disk_gb / Math.max(1, totalGb),
          <HintTree title="Largest downloads" items={largest.map((c) => ({ label: c.component_uid, value: formatGb((c.file_size_bytes ?? 0) / 2 ** 30) }))} />,
        )}
        {stat("Deploys 30 d", st.deploys_30d, "#cba6f7", st.deploys_30d / Math.max(1, maxDeploys))}
        {stat(
          "Failed downloads",
          st.failed_downloads ? (
            <Link to="/metrics?tab=overview" className="hover:underline">
              {st.failed_downloads}
            </Link>
          ) : (
            0
          ),
          st.failed_downloads ? "#f38ba8" : "#a6e3a1",
          st.failed_downloads ? 1 : 0,
        )}
      </div>
      {newer.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="text-xs font-semibold text-[#89b4fa]">Newer versions available</div>
          {newer.map((n) => (
            <div
              key={n.name}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg bg-[#1e1e2e] px-3 py-2 font-mono text-xs transition-opacity duration-300",
                leaving.has(n.newer.id) && "pointer-events-none opacity-0"
              )}
            >
              <span>
                {n.name}-{n.current} <span className="text-muted-foreground">→</span> <span className="text-[#89b4fa]">{n.newer.component_uid}</span>
                {n.newer.download_access && n.newer.download_access !== "unsupported" && (
                  <span className="ml-2 rounded-full bg-[#313244] px-1.5 py-px font-sans text-[10px] text-muted-foreground">
                    {n.newer.download_access === "broadcom_token" ? "Broadcom token" : "open download"}
                  </span>
                )}
              </span>
              {superadmin && (
                <Button size="sm" variant="outline" className="h-7 px-2.5 font-sans text-xs" onClick={() => {
                    const id = n.newer.id
                    setLeaving((l) => new Set(l).add(id))
                    // enable once the fade is done: the reload that follows removes the row
                    setTimeout(() => onEnable(n.newer).then((ok) => ok || setLeaving((l) => { const r = new Set(l); r.delete(id); return r })), 300)
                  }}
                >
                  Enable
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function LibrariesPage() {
  const { fetchLibraries, fetchComponents, resyncLibrary, fetchLibrariesState, enableComponent } = useApi()
  const [states, setStates] = useState<Map<string, LibraryState>>(new Map())
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const tokenSet = useBroadcomToken()
  const isSuperadmin = user?.superadmin ?? false
  const [libraries, setLibraries] = useState<Library[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState<Set<string>>(new Set())
  // The libraries resynced from this page since it opened: only their counts pop as they change
  const [resynced, setResynced] = useState<Set<string>>(new Set())
  // Each library's components (deleted ones aside, as on the Components page), refreshed with the
  // libraries so a resync's new components show as they land
  const [components, setComponents] = useState<ComponentFull[]>([])
  const { sorted } = useSort(libraries, "name")

  const handleResync = async (lib: Library) => {
    setSyncing((prev) => new Set(prev).add(lib.name))
    setResynced((prev) => new Set(prev).add(lib.name))
    try {
      await resyncLibrary(String(lib.id))
      toast.success(`Resync started for "${lib.name}"`)
      loadLibraries()
    } catch {
      toast.error(`Failed to resync "${lib.name}"`)
    } finally {
      setSyncing((prev) => {
        const next = new Set(prev)
        next.delete(lib.name)
        return next
      })
    }
  }

  const loadLibraries = useCallback(() => {
    fetchLibraries().then(setLibraries).catch(() => {})
    fetchComponents().then(setComponents).catch(() => {})
    fetchLibrariesState().then((st) => setStates(new Map(st.map((x) => [x.name, x])))).catch(() => {})
  }, [fetchLibraries, fetchComponents, fetchLibrariesState])

  useEffect(() => {
    fetchLibrariesState().then((st) => setStates(new Map(st.map((x) => [x.name, x])))).catch(() => {})
  }, [fetchLibrariesState])

  const enable = async (c: ComponentFull) => {
    try {
      await enableComponent(c.id)
      toast.success(`Enabling ${c.component_uid}`, { description: "Its download starts now." })
      loadLibraries()
      return true
    } catch (err) {
      toast.error(`Could not enable ${c.component_uid}`, { description: apiErrorDetail(err) })
      return false
    }
  }

  useEffect(() => {
    fetchLibraries()
      .then(setLibraries)
      .catch(() => toast.error("Failed to fetch libraries"))
      .finally(() => setLoading(false))
    fetchComponents().then(setComponents).catch(() => {})
  }, [fetchLibraries, fetchComponents])

  usePolling(loadLibraries)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Libraries</h1>
        <Badge variant="outline">{libraries.length} total</Badge>
      </div>

      {states.size > 0 && (() => {
        const all = [...states.values()]
        const sum = (k: "available" | "enabled" | "downloaded" | "on_disk_gb") => all.reduce((a, x) => a + x[k], 0)
        const last = all.map((x) => x.last_resync).filter(Boolean).sort().at(-1) ?? null
        return (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Libraries"
              color="#cba6f7"
              value={libraries.length}
              caption={`${libraries.filter((l) => l.enabled).length} enabled · ${libraries.filter((l) => !l.enabled).length} disabled`}
              bar={{ value: libraries.filter((l) => l.enabled).length, of: Math.max(1, libraries.length) }}
            />
            <StatTile
              label="Components"
              color="#89b4fa"
              value={sum("enabled")}
              unit={`/ ${sum("available")}`}
              caption={`${sum("enabled")} enabled · ${sum("downloaded")} downloaded`}
              bar={{ value: sum("enabled"), of: Math.max(1, sum("available")) }}
            />
            <StatTile label="Disk used" color="#a6e3a1" value={formatGb(sum("on_disk_gb"))} caption="downloaded components" action={<span className="text-xs text-[#89b4fa]">details →</span>} onClick={() => navigate("/metrics?tab=overview&focus=library-storage")} />
            <StatTile
              label="Last resync"
              color="#94e2d5"
              value={last ? timeAgo(last) : "—"}
              caption={all.filter((x) => x.last_resync).sort((a, b) => (b.last_resync ?? "").localeCompare(a.last_resync ?? "")).map((x) => `${x.name} ${timeAgo(x.last_resync!)}`).join(" · ") || "never"}
              hint={last ? formatDateTime(last) : undefined}
            />
          </div>
        )
      })()}

      {libraries.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-center text-sm text-muted-foreground">
              No libraries found
            </p>
          </CardContent>
        </Card>
      ) : (
        // one library per row, full width: most factories only have the default one
        <div className="space-y-4">
          {sorted.map((lib) => (
            <Card key={lib.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    {lib.name}
                    <StatusBadge status={lib.enabled ? "ENABLED" : "DISABLED"} />
                  </CardTitle>
                  {isSuperadmin && (
                    <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={syncing.has(lib.name)} onClick={() => handleResync(lib)}>
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing.has(lib.name) ? "animate-spin" : ""}`} />
                      Resync
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {lib.description && <p className="text-sm text-muted-foreground">{lib.description}</p>}
                {/^https?:\/\//.test(lib.git_url) ? (
                  <a href={lib.git_url} target="_blank" rel="noopener noreferrer" className="block truncate font-mono text-xs text-[#89b4fa] underline-offset-2 hover:underline">
                    {lib.git_url}
                  </a>
                ) : (
                  // file:// and the like are paths on the zPodFactory host: nothing a browser can open
                  <span className="block truncate font-mono text-xs text-muted-foreground" data-hint="On the zPodFactory host">
                    {lib.git_url}
                  </span>
                )}
                <LibraryStats
                  st={states.get(lib.name)}
                  comps={components.filter((c) => c.library_name === lib.name)}
                  onEnable={enable}
                  tokenSet={tokenSet}
                  superadmin={isSuperadmin}
                  totalGb={[...states.values()].reduce((a, x) => a + x.on_disk_gb, 0)}
                  maxDeploys={Math.max(0, ...[...states.values()].map((x) => x.deploys_30d))}
                  live={resynced.has(lib.name)}
                  gitUrl={lib.git_url}
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
