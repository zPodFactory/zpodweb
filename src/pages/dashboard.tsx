import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router"
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import {
  Activity,
  AlertTriangle,
  Hammer,
  Server,
} from "lucide-react"
import { toast } from "sonner"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useRowHoverCard } from "@/hooks/use-cursor-card"
import { useZpodOldDays } from "@/hooks/use-zpod-old-days"
import { HOVER_CARD_DELAY } from "@/lib/hover"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { StatusBadge } from "@/components/status-badge"
import { TreeConnector, TreeTrunk } from "@/components/tree-trunk"
import { BuildProgressHoverContent } from "@/components/build-progress-hover"
import { OwnerLinks, ProfileLink } from "@/components/entity-links"
import { buildHoverRows, groupDeployedByUid } from "@/lib/build-progress"
import { flattenProfileItems } from "@/lib/profile-utils"
import { extractComponentType } from "@/lib/component-colors"
import { isInProgressStatus } from "@/lib/status-colors"
import { timeAgo, zpodBuildPct, zpodSetupStatus, zpodShowsProgress } from "@/lib/zpod-utils"
import { cn, formatDateTime } from "@/lib/utils"
import type { AttentionItem, EndpointSummary, Profile, ProfileItem, Zpod, ZpodFootprint } from "@/types"
import { useAuthStore } from "@/stores/auth-store"
import { Meter } from "@/components/stats/meter"
import { StatTile as SharedTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { heatScale, profileColor } from "@/lib/heat"
import { formatGb } from "@/lib/stats"
import { ageColor, ageDays } from "@/lib/age"


/** How many recent zPods the dashboard lists */
const RECENT = 10
/** Most zPods a tree lists in a hover card or tooltip; the rest are counted */
const TREE_MAX = 12

const isFailed = (z: Zpod) => z.status.endsWith("_FAILED")

/** Components of a zPod that are not ACTIVE */
function downComponents(z: Zpod) {
  return (z.components ?? []).filter((c) => c.status !== "ACTIVE")
}

/**
 * zPods as a tree, each with its status: the layout of the build progress hover card's
 * components, so the dashboard's hover cards read the same way.
 */
function ZpodTree({ zpods }: { zpods: Zpod[] }) {
  const shown = zpods.slice(0, TREE_MAX)
  return (
    <>
      <div>
        {shown.map((z, i) => (
          <div key={z.id} className="flex min-h-[28px] items-center text-sm">
            <TreeTrunk first={i === 0} last={i === shown.length - 1} />
            <TreeConnector />
            <span className="ml-1.5 truncate text-zinc-300">{z.name}</span>
            <span className="ml-auto shrink-0 pl-3">
              <StatusBadge status={z.status} />
            </span>
          </div>
        ))}
      </div>
      {zpods.length > shown.length && (
        <p className="mt-1 pl-5 text-xs text-zinc-500">and {zpods.length - shown.length} more</p>
      )}
    </>
  )
}

const CARD_SURFACE = "border-[#45475a] bg-[#11111b] shadow-lg shadow-black/30"

/** The header and tree of a hover card or tooltip listing zPods */
function ZpodTreeCard({ title, zpods, hint }: { title: string; zpods: Zpod[]; hint?: string }) {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <p className="truncate text-sm font-bold text-zinc-100">{title}</p>
        <span className="shrink-0 text-xs tabular-nums text-zinc-400">
          {zpods.length} zPod{zpods.length !== 1 ? "s" : ""}
        </span>
      </div>
      {zpods.length > 0 && (
        <div className="mt-2">
          <ZpodTree zpods={zpods} />
        </div>
      )}
      {hint && <p className="mt-2 text-[11px] text-zinc-500">{hint}</p>}
    </>
  )
}

/** How long the cursor rests on a profile's bar before its tooltip shows, as for every hover card:
 *  recharts shows a tooltip at once, so the delay is kept here */
const PROFILE_TOOLTIP_DELAY = HOVER_CARD_DELAY

/** A profile bar's tooltip: its zPods as a tree */
function ProfileTooltip({
  active,
  label,
  zpodsByProfile,
}: {
  active?: boolean
  label?: string | number
  zpodsByProfile: Map<string, Zpod[]>
}) {
  // The bar whose tooltip is due: set once the cursor has rested on it, cleared when it leaves
  // the chart (both from a timer, so a bar entered again waits again)
  const [shown, setShown] = useState<string | null>(null)
  const key = active && label !== undefined ? String(label) : null
  useEffect(() => {
    const timer = setTimeout(() => setShown(key), key ? PROFILE_TOOLTIP_DELAY : 0)
    return () => clearTimeout(timer)
  }, [key])
  if (!key) return null
  // Rendered, but hidden, through the delay: recharts places a tooltip once it has measured it,
  // so it is already at the bar when it shows rather than one frame at its last place
  return (
    <div className={cn("min-w-[260px] rounded-md border px-4 py-3", CARD_SURFACE, shown !== key && "invisible")}>
      <ZpodTreeCard
        title={String(label)}
        zpods={zpodsByProfile.get(String(label)) ?? []}
        hint="Click to list them on the zPods page"
      />
    </div>
  )
}

interface Stat {
  label: string
  value: number
  caption: string
  icon: typeof Server
  accent: string
  to: string
  zpods: Zpod[]
  /** Striped accent: something is happening */
  busy?: boolean
}


interface Breakdown {
  key: string
  label: string
  zpods: Zpod[]
}

/** A ranked list with bars (zPods per endpoint, per owner): a row opens the zPods page filtered
 *  on it, and its zPods show on hover */
function BreakdownCard({
  title,
  icon: Icon,
  items,
  to,
  color,
}: {
  title: string
  icon: typeof Server
  items: Breakdown[]
  to: (key: string) => string
  color: string
}) {
  const max = Math.max(1, ...items.map((i) => i.zpods.length))
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4 text-muted-foreground" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0.5">
        {items.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">None yet</p>}
        {items.map((item) => (
          <HoverCard key={item.key}>
            <HoverCardTrigger asChild>
              <Link
                to={to(item.key)}
                className="group -mx-2 block rounded-md px-2 py-1.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate group-hover:text-[#89b4fa]">{item.label}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.zpods.length}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${(item.zpods.length / max) * 100}%`, backgroundColor: color, opacity: 0.8 }}
                  />
                </div>
              </Link>
            </HoverCardTrigger>
            <HoverCardContent side="left" align="start" className={cn("min-w-[280px] px-4 py-3", CARD_SURFACE)}>
              <ZpodTreeCard title={item.label} zpods={item.zpods} hint="Click to list them on the zPods page" />
            </HoverCardContent>
          </HoverCard>
        ))}
      </CardContent>
    </Card>
  )
}



const SEVERITY_COLOR = { critical: "#f38ba8", warning: "#f9e2af", info: "#89b4fa" } as const
const KIND_LABEL: Record<string, string> = {
  deploy_failed: "Deploy failed",
  zpod_failed: "zPod failed",
  components_down: "Components down",
  zpod_old: "Old zPod",
  download_failed: "Download failed",
  profile_not_ready: "Profile not ready",
  endpoint_down: "Endpoint health",
  endpoint_partial: "Endpoint partly read",
  reboot_pending: "Factory",
  endpoint_maintenance: "Maintenance",
}
const LINK_LABEL: Record<string, string> = {
  deploy_failed: "Activity",
  zpod_failed: "Activity",
  components_down: "zPod",
  zpod_old: "zPod",
  download_failed: "Components",
  profile_not_ready: "Profiles",
  endpoint_down: "Endpoint",
  endpoint_partial: "Endpoint",
  endpoint_maintenance: "Endpoint",
  reboot_pending: "Factory",
}

/** Superadmins: what the other pages flag, critical first; failures dismissable as on Metrics */
function AttentionInbox({ items, onChanged }: { items: AttentionItem[]; onChanged: () => void }) {
  const { dismissEngineFailure, dismissLibraryFailure } = useApi()
  const superadmin = !!useAuthStore((st) => st.user?.superadmin)
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? items : items.slice(0, 8)
  const dismiss = async (i: AttentionItem) => {
    try {
      if (i.kind === "deploy_failed") await dismissEngineFailure(i.dismiss_key!)
      else await dismissLibraryFailure(i.dismiss_key!)
      toast.success("Dismissed", { description: i.kind === "deploy_failed" ? "It shows again only if it fails again." : "Component disabled; enable it to retry the download." })
      onChanged()
    } catch {
      toast.error("Could not dismiss")
    }
  }
  if (!items.length) return null
  return (
    <Card>
      <CardHeader className="flex-row items-baseline justify-between space-y-0 pb-3">
        <CardTitle className="text-base">
          Needs attention <span className="text-xs font-normal text-muted-foreground">{items.length} items</span>
        </CardTitle>
        <span className="text-[11px] text-muted-foreground">
          all sources · dismiss superadmin only
          {items.length > 8 && (
            <button type="button" className="ml-3 text-[#89b4fa] hover:underline" onClick={() => setShowAll(!showAll)}>
              {showAll ? "show fewer" : `show all ${items.length}`}
            </button>
          )}
        </span>
      </CardHeader>
      <CardContent className="space-y-2">
        {shown.map((i) => (
          <div key={`${i.kind}:${i.title}:${i.dismiss_key ?? ""}`} className="grid grid-cols-[1rem_10rem_minmax(0,1fr)_auto_1.5rem] items-center gap-2 rounded-lg bg-[#1e1e2e] px-3 py-2.5 text-[13px]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SEVERITY_COLOR[i.severity] }} />
            <span className="font-semibold" style={{ color: SEVERITY_COLOR[i.severity] }}>
              {KIND_LABEL[i.kind] ?? i.kind}
            </span>
            <StatHint className="min-w-0 truncate" hint={<span className="block whitespace-pre-wrap">{i.detail}</span>}>
              {i.title} · {i.detail}
              {i.at && <span className="text-muted-foreground"> · {timeAgo(i.at)}</span>}
            </StatHint>
            <Link to={i.link} className="text-xs text-[#89b4fa] underline-offset-2 hover:underline">
              {LINK_LABEL[i.kind] ?? "Open"} →
            </Link>
            {superadmin && i.dismiss_key && (i.kind === "deploy_failed" || i.kind === "download_failed") ? (
              <button type="button" aria-label="Dismiss" className="text-muted-foreground hover:text-foreground" onClick={() => dismiss(i)}>
                ×
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** Superadmins: each endpoint's CPU, memory and storage against capacity, as measured */
function CapacityCard({ summary, endpoints }: { summary: EndpointSummary[]; endpoints: Map<number, string> }) {
  const bar = (pct: number | null | undefined) => (pct == null ? "#7f849c" : pct >= 85 ? "#f38ba8" : pct >= 60 ? "#f9e2af" : "#a6e3a1")
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Capacity · where can I deploy</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {summary.map((e) => {
          const down = e.health && (e.health.vcenter_ok === false || e.health.nsx_ok === false)
          const free = e.mem_capacity_mb != null && e.mem_consumed_mb != null ? e.mem_capacity_mb - e.mem_consumed_mb : null
          return (
            <div key={e.endpoint_id} className="space-y-2 rounded-lg bg-[#1e1e2e] p-3">
              <div className="flex items-baseline justify-between gap-2">
                <Link to={`/endpoints/${e.endpoint_id}`} className="font-medium hover:underline">
                  {endpoints.get(e.endpoint_id) ?? e.endpoint_id}
                </Link>
                {down ? (
                  <span className="text-xs font-semibold text-[#f38ba8]">{e.health?.vcenter_ok === false ? "vCenter down" : "NSX down"} · deploys fail</span>
                ) : !e.fresh ? (
                  <span className="text-xs text-[#f9e2af]">not sampled lately</span>
                ) : null}
              </div>
              <div className="grid grid-cols-[2.5rem_1fr] items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
                <span>CPU</span>
                <Meter value={e.cpu_demand_pct ?? 0} of={100} color={bar(e.cpu_demand_pct)} hint={`demand ${e.cpu_demand_pct ?? "—"}% of the cluster`} />
                <span>Mem</span>
                <Meter value={e.mem_consumed_pct ?? 0} of={100} color={bar(e.mem_consumed_pct)} hint={free != null ? `${Math.round(free / 1024)} GB free of ${Math.round((e.mem_capacity_mb ?? 0) / 1024)} GB` : "not sampled"} />
                <span>Disk</span>
                <Meter
                  value={e.ds_used_pct ?? 0}
                  of={100}
                  color={bar(e.ds_used_pct)}
                  hint={e.ds_used_pct != null && e.ds_capacity_gb ? `${formatGb(e.ds_capacity_gb * (1 - e.ds_used_pct / 100))} free of ${formatGb(e.ds_capacity_gb)} · zPod datastore` : "not sampled"}
                />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}


/** The recent zPods as a table: name, profile, endpoint, owners and networks as links, status (a
 *  bar under the row while it builds), then the time since it was deployed. The Network cell
 *  opens the zPod's summary, and the rest of a building zPod's row its progress */
function RecentTable({
  zpods,
  profileSteps,
  footprint,
  heat,
  now,
}: {
  zpods: Zpod[]
  profileSteps: Map<string, (ProfileItem | ProfileItem[])[]>
  footprint?: Map<number, ZpodFootprint>
  heat?: (mb: number) => string | undefined
  now: number
}) {
  const buildCard = useRowHoverCard("[data-zpod-networks], [data-zpod-card]")
  const oldDays = useZpodOldDays()
  return (
    <Table
      // Tighter cells than the default (px-3, not p-4 all round), as on the zPods and Components
      // pages; the progress bar's cell keeps none with !
      className="[&_td]:px-3 [&_th]:px-3"
    >
      <TableHeader>
        <TableRow>
          <TableHead>zPod</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden md:table-cell">Profile</TableHead>
          <TableHead className="hidden md:table-cell">Owner</TableHead>
          {footprint && <TableHead className="hidden lg:table-cell">Footprint</TableHead>}
          <TableHead>Age</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {zpods.map((zpod) => {
          const steps = profileSteps.get(zpod.profile) ?? []
          const total = flattenProfileItems(steps).length
          const showProgress = zpodShowsProgress(zpod, total)
          const pct = zpodBuildPct(zpod, total)
          const done = (zpod.components ?? []).filter((c) => c.status === "ACTIVE").length
          const fp = footprint?.get(zpod.id)
          const days = ageDays(zpod.creation_date, now)
          return (
            <HoverCard key={zpod.id} {...buildCard.root(zpod.id)}>
              <HoverCardTrigger asChild {...buildCard.trigger()}>
                <TableRow>
                  <TableCell>
                    <Link to={`/zpods/${zpod.id}`} className="font-semibold text-[#89b4fa] hover:underline">
                      {zpod.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {showProgress ? (
                      <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[#45475a]">
                          <span className="block h-full rounded-full bg-[#89b4fa]" style={{ width: `${pct}%` }} />
                        </span>
                        {total ? `${done}/${total}` : `${pct}%`}
                      </span>
                    ) : (
                      <StatusBadge status={zpod.status} />
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: profileColor(zpod.profile) }} />
                      <ProfileLink name={zpod.profile} />
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <OwnerLinks zpod={zpod} />
                  </TableCell>
                  {footprint && (
                    <TableCell className="hidden font-semibold tabular-nums lg:table-cell" style={{ color: fp ? heat?.(fp.vcpu) : undefined }}>
                      {fp ? `${fp.vcpu} vCPU · ${Math.round(fp.vmem_mb / 1024)} GB` : "—"}
                    </TableCell>
                  )}
                  <TableCell className="font-semibold tabular-nums">
                    <StatHint hint={<HintCard title="Created" rows={[{ label: "", value: formatDateTime(zpod.creation_date) }]} />}>
                      <span style={{ color: ageColor(days, oldDays) }}>{timeAgo(zpod.creation_date)}</span>
                    </StatHint>
                  </TableCell>
                </TableRow>
              </HoverCardTrigger>
              {showProgress && (
                <BuildProgressHoverContent
                  setupStatus={zpodSetupStatus(zpod)}
                  creationDate={zpod.creation_date}
                  pct={pct}
                  hoverRows={buildHoverRows(steps)}
                  deployedByUid={groupDeployedByUid(zpod.components ?? [])}
                  side="bottom"
                  align="start"
                  alignOffset={buildCard.alignOffset}
                />
              )}
            </HoverCard>
          )
        })}
      </TableBody>
    </Table>
  )
}

/** Groups zPods by one or more keys each, largest group first */
function breakdown(zpods: Zpod[], keys: (z: Zpod) => { key: string; label: string }[]): Breakdown[] {
  const map = new Map<string, Breakdown>()
  for (const z of zpods) {
    for (const { key, label } of keys(z)) {
      const entry = map.get(key) ?? { key, label, zpods: [] }
      entry.zpods.push(z)
      map.set(key, entry)
    }
  }
  return [...map.values()].sort((a, b) => b.zpods.length - a.zpods.length || a.label.localeCompare(b.label))
}

export function DashboardPage() {
  const { fetchZpods, fetchProfiles, fetchEndpoints, fetchAttention, fetchEndpointsSummary, fetchZpodFootprint } = useApi()
  const navigate = useNavigate()
  const me = useAuthStore((st) => st.user)
  const superadmin = !!me?.superadmin
  const [scope, setScope] = useState<"me" | "factory">(superadmin ? "factory" : "me")
  const [attention, setAttention] = useState<AttentionItem[]>([])
  const [summary, setSummary] = useState<EndpointSummary[]>([])
  const [footprint, setFootprint] = useState<Map<number, ZpodFootprint>>(new Map())
  const [endpointNames, setEndpointNames] = useState<Map<number, string>>(new Map())
  const [now, setNow] = useState(() => Date.now())
  const loadSuper = useCallback(() => {
    fetchZpodFootprint().then((f) => setFootprint(new Map(f.map((x) => [x.zpod_id, x])))).catch(() => {})
    if (!superadmin) return
    fetchAttention().then(setAttention).catch(() => {})
    fetchEndpointsSummary().then(setSummary).catch(() => {})
  }, [superadmin, fetchAttention, fetchEndpointsSummary, fetchZpodFootprint])
  useEffect(() => {
    loadSuper()
  }, [loadSuper])
  usePolling(loadSuper, 60)
  const [allZpods, setZpods] = useState<Zpod[]>([])
  const isMine = (z: Zpod) => (z.permissions ?? []).some((p) => p.permission === "OWNER" && p.users.some((u) => u.id === me?.id))
  const zpods = scope === "me" ? allZpods.filter(isMine) : allZpods
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  const loadZpods = useCallback(() => {
    fetchZpods()
      .then((z) => {
        setZpods(z)
        setNow(Date.now())
      })
      .catch(() => {})
  }, [fetchZpods])

  useEffect(() => {
    Promise.all([fetchZpods(), fetchProfiles()])
      .then(([z, p]) => {
        setZpods(z)
        setProfiles(p)
      })
      .catch(() => toast.error("Failed to fetch zpods"))
      .finally(() => setLoading(false))
  }, [fetchZpods, fetchProfiles])

  usePolling(loadZpods)

  useEffect(() => {
    fetchEndpoints()
      .then((eps) => {
        setEndpointNames(new Map(eps.map((e) => [e.id, e.name])))
      })
      .catch(() => {})
  }, [fetchEndpoints])

  // Sorted by name once, so every list and tree below reads alphabetically
  const byName = useMemo(() => [...zpods].sort((a, b) => a.name.localeCompare(b.name)), [zpods])
  const heat = useMemo(() => {
    const scale = heatScale([...footprint.values()].map((f) => f.vcpu))
    return (mb: number) => scale(mb)
  }, [footprint])

  const profileSteps = useMemo(() => new Map(profiles.map((p) => [p.name, p.profile])), [profiles])

  const byProfile = useMemo(
    () => breakdown(byName, (z) => [{ key: z.profile || "unknown", label: z.profile || "unknown" }]),
    [byName]
  )
  const zpodsByProfile = useMemo(() => new Map(byProfile.map((b) => [b.key, b.zpods])), [byProfile])
  const chartData = byProfile.map((b) => ({ profile: b.key, count: b.zpods.length }))

  const byEndpoint = useMemo(
    () => breakdown(byName, (z) => (z.endpoint ? [{ key: z.endpoint.name, label: z.endpoint.name }] : [])),
    [byName]
  )

  const recent = useMemo(
    () =>
      [...zpods]
        .sort((a, b) => new Date(b.creation_date).getTime() - new Date(a.creation_date).getTime())
        .slice(0, RECENT),
    [zpods]
  )

  const active = byName.filter((z) => z.status === "ACTIVE")
  const inProgress = byName.filter((z) => isInProgressStatus(z.status))
  const failed = byName.filter(isFailed)
  const pctOf = (n: number) => (zpods.length ? Math.round((n / zpods.length) * 100) : 0)
  const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? "s" : ""}`

  const stats: Stat[] = [
    {
      label: "Total zPods",
      value: zpods.length,
      caption: `on ${plural(byEndpoint.length, "endpoint")}, from ${plural(byProfile.length, "profile")}`,
      icon: Server,
      accent: "#b4befe",
      to: "/zpods",
      zpods: byName,
    },
    {
      label: "Active",
      value: active.length,
      caption: `${pctOf(active.length)}% of all zPods`,
      icon: Activity,
      accent: "#a6e3a1",
      to: "/zpods?status=ACTIVE",
      zpods: active,
    },
    {
      label: "In progress",
      value: inProgress.length,
      caption: inProgress.length ? "pending, building, running scripts or deleting" : "nothing running",
      icon: Hammer,
      accent: "#89b4fa",
      to: "/zpods?status=BUILDING",
      zpods: inProgress,
      busy: inProgress.length > 0,
    },
    {
      label: "Failed",
      value: failed.length,
      caption: failed.length ? "a deploy or a destroy failed" : "no failures",
      icon: AlertTriangle,
      accent: "#f38ba8",
      to: "/zpods?status=FAILED",
      zpods: failed,
    },
  ]

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
        <Skeleton className="h-96" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        {superadmin ? (
          <div role="group" aria-label="Scope" className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs">
            {(["me", "factory"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)} className={cn("rounded px-3 py-1 font-medium", scope === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {k === "me" ? "Me" : "Factory"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {scope === "me" && (
        <p className="text-sm text-muted-foreground">
          You own <span className="font-semibold text-foreground">{zpods.length}</span> zPod{zpods.length === 1 ? "" : "s"}
          {me?.max_zpods != null && me.max_zpods > 0 && <> of your quota of {me.max_zpods}</>}
          {(() => {
            const mine = zpods.map((z) => footprint.get(z.id)).filter(Boolean) as ZpodFootprint[]
            return mine.length ? (
              <>
                {" "}
                · {mine.reduce((a, f) => a + f.vcpu, 0)} vCPU, {Math.round(mine.reduce((a, f) => a + f.mem_host_mb, 0) / 1024)} GB consumed on the hosts
              </>
            ) : null
          })()}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <SharedTile
            key={stat.label}
            label={stat.label}
            color={stat.accent}
            value={stat.value}
            caption={stat.caption}
            action={<span className="text-xs text-[#89b4fa]">list →</span>}
            onClick={() => navigate(stat.to)}
            bar={{ value: stat.value, of: Math.max(1, zpods.length), hint: <ZpodTreeCard title={stat.label} zpods={stat.zpods} hint={stat.zpods.length ? "Click to list them on the zPods page" : "None right now"} /> }}
          />
        ))}
      </div>

      <AttentionInbox
        items={[
          ...byName.filter(isFailed).map((z) => ({ kind: "zpod_failed", severity: "critical", title: z.name, detail: z.status.replace(/_/g, " ").toLowerCase(), link: `/zpods/${z.id}?tab=activity`, at: z.last_modified_date ?? null, dismiss_key: null }) as AttentionItem),
          ...byName
            .filter((z) => z.status === "ACTIVE" && downComponents(z).length > 0)
            .map((z) => ({ kind: "components_down", severity: "warning", title: z.name, detail: `${downComponents(z).length} component(s) down: ${downComponents(z).slice(0, 3).map((c) => c.hostname ?? extractComponentType(c.component.component_uid)).join(", ")}`, link: `/zpods/${z.id}?tab=components`, at: null, dismiss_key: null }) as AttentionItem),
          ...(superadmin && scope === "factory" ? attention : []),
        ]}
        onChanged={loadSuper}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-baseline justify-between space-y-0 pb-2">
            <CardTitle className="text-base">zPods per profile</CardTitle>
            <span className="text-[11px] text-muted-foreground">fixed colour per profile</span>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">No zPods yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart
                  data={chartData}
                  margin={{ left: 10, right: 10, bottom: 5 }}
                  // Anywhere in a profile's column: the zPods page filtered on that profile
                  onClick={(state) => {
                    if (state.activeLabel !== undefined && state.activeLabel !== "unknown")
                      navigate(`/zpods?profile=${encodeURIComponent(String(state.activeLabel))}`)
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <XAxis
                    dataKey="profile"
                    tick={{ fontSize: 11, fill: "#a6adc8" }}
                    tickLine={false}
                    axisLine={{ stroke: "#45475a" }}
                    interval={0}
                  />
                  <YAxis hide allowDecimals={false} domain={[0, (max: number) => Math.ceil(max * 1.2) + 1]} />
                  {/* No animation: recharts slides its tooltip from where it last was, which after the delay
                      is the chart's left edge, so it would glide in from there */}
                  <Tooltip
                    content={<ProfileTooltip zpodsByProfile={zpodsByProfile} />}
                    cursor={{ fill: "#585b7033" }}
                    isAnimationActive={false}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false} label={{ position: "top", fontSize: 11, fill: "#a6adc8" }}>
                    {chartData.map((d) => (
                      <Cell key={d.profile} fill={profileColor(d.profile)} fillOpacity={0.85} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {superadmin && scope === "factory" && summary.length > 0 ? (
          <CapacityCard summary={summary} endpoints={endpointNames} />
        ) : (
          <BreakdownCard
            title="zPods per Endpoint"
            icon={Server}
            items={byEndpoint}
            to={(key) => `/zpods?endpoint=${encodeURIComponent(key)}`}
            color="#89b4fa"
          />
        )}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">Recent zPods</CardTitle>
          <Link to="/zpods" className="text-xs text-[#89b4fa] underline-offset-2 hover:underline">
            All zPods →
          </Link>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No zpods found</p>
          ) : (
            <RecentTable zpods={recent} profileSteps={profileSteps} footprint={footprint} heat={heat} now={now} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
