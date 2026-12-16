import React, { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { useZpodOldDays } from "@/hooks/use-zpod-old-days"
import { useAuthStore } from "@/stores/auth-store"
import { usePreferencesStore } from "@/stores/preferences-store"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SearchPicker } from "@/components/search-picker"
import { SortableHead } from "@/components/sortable-head"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { IconTooltip } from "@/components/icon-tooltip"
import { Plus, Info, Trash2, Settings2, KeyRound, Search, Rows3, LayoutList, ArrowUpNarrowWide, ArrowDownWideNarrow } from "lucide-react"
import type { Endpoint, Zpod, ZpodFootprint, Profile, ProfileItem } from "@/types"
import { SELECTED_TILE, StatTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { heatScale } from "@/lib/heat"
import { ageColor, ageDays, ageText } from "@/lib/age"
import { ComponentChip, FootprintCell, ZpodDetails, ZpodListView, ZpodNetworksSummary } from "@/components/zpod-list-view"
import { componentChips } from "@/lib/zpod-chips"
import { useCursorCard, useRowHoverCard } from "@/hooks/use-cursor-card"
import { EndpointLink, OwnerLinks, ProfileLink, ZpodLink } from "@/components/entity-links"
import { HintTree } from "@/components/tree-trunk"
import { isZpodMaintainer, zpodBuildPct, zpodSetupStatus, zpodShowsProgress } from "@/lib/zpod-utils"
import { StatusBadge } from "@/components/status-badge"
import { isInProgressStatus } from "@/lib/status-colors"
import {
  HoverCard,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Progress } from "@/components/ui/progress"
import { ZpodCreateDialog } from "@/components/zpod-create-dialog"
import { MaintenanceButton } from "@/components/endpoint-maintenance"
import { BuildProgressHoverContent } from "@/components/build-progress-hover"
import { buildHoverRows, groupDeployedByUid } from "@/lib/build-progress"
import { flattenProfileItems } from "@/lib/profile-utils"
import { apiErrorDetail, cn, copyToClipboard, formatDateTime } from "@/lib/utils"




// --- Column visibility ---

/** All toggleable columns with their table config */
const OPTIONAL_COLUMNS = [
  { key: "profile",    label: "Profile",    sortKey: "profile",                               breakpoint: "hidden md:table-cell" },
  { key: "components", label: "Components", sortKey: "components.length",                     breakpoint: "hidden lg:table-cell" },
  { key: "networks",   label: "Networks",   sortKey: "networks.0.cidr",                       breakpoint: "hidden xl:table-cell" },
  { key: "footprint",  label: "Footprint",  sortKey: "fp_vcpu",                               breakpoint: "hidden lg:table-cell" },
  { key: "age",        label: "Age",        sortKey: "age_days",                              breakpoint: "hidden md:table-cell" },
  { key: "owners",     label: "Owner",      sortKey: "permissions.0.users.0.username",         breakpoint: "hidden xl:table-cell" },
  { key: "endpoint",   label: "Endpoint",   sortKey: "endpoint.name",                         breakpoint: "hidden 3xl:table-cell" },
] as const

type ColumnKey = (typeof OPTIONAL_COLUMNS)[number]["key"]

const STORAGE_KEY_PREFIX = "zpodweb:columns:"

function loadColumnPrefs(username: string, defaults: Record<ColumnKey, boolean>): Record<ColumnKey, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + username)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, boolean>
      // Merge with defaults so new columns get their default value
      const result = { ...defaults }
      for (const k of Object.keys(result) as ColumnKey[]) {
        if (k in parsed) result[k] = parsed[k]
      }
      return result
    }
  } catch { /* ignore corrupt data */ }
  return defaults
}

function saveColumnPrefs(username: string, prefs: Record<ColumnKey, boolean>) {
  localStorage.setItem(STORAGE_KEY_PREFIX + username, JSON.stringify(prefs))
}

const VIEWS = [
  { id: "table", label: "Table", icon: Rows3 },
  { id: "list", label: "List", icon: LayoutList },
] as const

/** The toolbar's sort menu, the same keys the table's column headers sort on */
const SORT_FIELDS = [
  { key: "name", label: "Name" },
  { key: "status", label: "Status" },
  { key: "profile", label: "Profile" },
  { key: "endpoint.name", label: "Endpoint" },
  { key: "networks.0.cidr", label: "Network" },
  { key: "permissions.0.users.0.username", label: "Owner" },
  { key: "fp_vcpu", label: "Footprint" },
  { key: "age_days", label: "Age" },
] as const

const VALID_STATUS_FILTERS = ["ACTIVE", "BUILDING", "FAILED"] as const
type StatusFilter = "ALL" | (typeof VALID_STATUS_FILTERS)[number]

function parseStatusParam(value: string | null): StatusFilter {
  if (value && (VALID_STATUS_FILTERS as readonly string[]).includes(value)) {
    return value as StatusFilter
  }
  return "ALL"
}

/** A row of the list: the zPod with its footprint and age, flat so the columns sort on them */
export type ZpodRow = Zpod & { fp: ZpodFootprint | null; fp_vcpu: number | null; fp_mem_host_mb: number | null; age_days: number }

const gbOf = (mb: number) => `${Math.round(mb / 1024)} GB`

function AgeCell({ zpod, days, oldDays }: { zpod: Zpod; days: number; oldDays: number }) {
  return (
    <StatHint
      hint={
        <div className="space-y-0.5 whitespace-nowrap py-0.5">
          <div className="text-[10px] uppercase tracking-[0.06em] text-muted-foreground">Created</div>
          <div className="font-medium tabular-nums text-foreground">{formatDateTime(zpod.creation_date)}</div>
          <div className="text-[11px] text-muted-foreground">{days === 1 ? "1 day" : `${days} days`} ago</div>
        </div>
      }
    >
      <span className="tabular-nums font-medium" style={{ color: ageColor(days, oldDays) }}>
        {ageText(days)}
      </span>
    </StatHint>
  )
}

export function ZpodsPage() {
  const { fetchZpods, fetchProfiles, fetchEndpoints, deleteZpod, fetchZpodFootprint } = useApi()
  const oldDays = useZpodOldDays()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()
  const [zpods, setZpods] = useState<Zpod[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [destroyTarget, setDestroyTarget] = useState<Zpod | null>(null)
  const [destroying, setDestroying] = useState(false)
  const [filter, setFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => parseStatusParam(searchParams.get("status")))
  const [ownerFilter, setOwnerFilter] = useState(
    () => searchParams.get("owner") ?? (usePreferencesStore.getState().zpodsOwner === "mine" && user?.username ? user.username : "ALL"),
  )
  // ?profile=, ?endpoint= and ?owner= (names), from the dashboard's breakdowns
  const [profileFilter, setProfileFilter] = useState(() => searchParams.get("profile") ?? "ALL")
  // Each endpoint's NSX T0, for the network diagram in a List row's hover card
  const [t0ByEndpoint, setT0ByEndpoint] = useState<Map<number, string>>(new Map())
  const [endpointFilter, setEndpointFilter] = useState(() => searchParams.get("endpoint") ?? "ALL")
  const [footprint, setFootprint] = useState<Map<number, ZpodFootprint>>(new Map())
  // read when the data is, so the ages stay pure in render
  const [now, setNow] = useState(() => Date.now())

  // Sync the filters when URL search params change (e.g. header badge click while already on /zpods)
  useEffect(() => {
    const fromUrl = parseStatusParam(searchParams.get("status"))
    setStatusFilter(fromUrl)
    const profile = searchParams.get("profile")
    if (profile) setProfileFilter(profile)
    const endpoint = searchParams.get("endpoint")
    if (endpoint) setEndpointFilter(endpoint)
    const owner = searchParams.get("owner")
    if (owner) setOwnerFilter(owner)
  }, [searchParams])

  // Unique filter values across all zpods
  const allOwners = useMemo(() => {
    const set = new Set<string>()
    for (const z of zpods) {
      for (const p of z.permissions ?? []) {
        if (p.permission === "OWNER") {
          for (const u of p.users) set.add(u.username)
        }
      }
    }
    return Array.from(set).sort()
  }, [zpods])

  const allProfiles = useMemo(() =>
    Array.from(new Set(zpods.map((z) => z.profile))).sort()
  , [zpods])

  const allEndpoints = useMemo(() =>
    Array.from(new Set(zpods.map((z) => z.endpoint?.name).filter(Boolean) as string[])).sort()
  , [zpods])

  // every filter but the status one: what the status tiles count
  const filteredExceptStatus = useMemo(() => {
    return zpods.filter((z) => {
      const q = filter.toLowerCase()
      const matchesText = !q ||
        z.name.toLowerCase().includes(q) ||
        z.domain.toLowerCase().includes(q) ||
        z.profile.toLowerCase().includes(q) ||
        (z.endpoint?.name ?? "").toLowerCase().includes(q)
      const matchesOwner =
        ownerFilter === "ALL" ||
        (z.permissions ?? []).some((p) =>
          p.permission === "OWNER" && p.users.some((u) => u.username === ownerFilter)
        )
      const matchesProfile = profileFilter === "ALL" || z.profile === profileFilter
      const matchesEndpoint = endpointFilter === "ALL" || z.endpoint?.name === endpointFilter
      return matchesText && matchesOwner && matchesProfile && matchesEndpoint
    })
  }, [zpods, filter, ownerFilter, profileFilter, endpointFilter])

  const filtered = useMemo(() => {
    return zpods.filter((z) => {
      const q = filter.toLowerCase()
      const matchesText = !q ||
        z.name.toLowerCase().includes(q) ||
        z.domain.toLowerCase().includes(q) ||
        z.profile.toLowerCase().includes(q) ||
        (z.endpoint?.name ?? "").toLowerCase().includes(q)
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && z.status === "ACTIVE") ||
        (statusFilter === "BUILDING" && isInProgressStatus(z.status)) ||
        (statusFilter === "FAILED" && z.status.endsWith("_FAILED"))
      const matchesOwner =
        ownerFilter === "ALL" ||
        (z.permissions ?? []).some((p) =>
          p.permission === "OWNER" && p.users.some((u) => u.username === ownerFilter)
        )
      const matchesProfile = profileFilter === "ALL" || z.profile === profileFilter
      const matchesEndpoint = endpointFilter === "ALL" || z.endpoint?.name === endpointFilter
      return matchesText && matchesStatus && matchesOwner && matchesProfile && matchesEndpoint
    })
  }, [zpods, filter, statusFilter, ownerFilter, profileFilter, endpointFilter])

  const rows: ZpodRow[] = useMemo(
    () =>
      filtered.map((z) => {
        const fp = footprint.get(z.id) ?? null
        return { ...z, fp, fp_vcpu: fp?.vcpu ?? null, fp_mem_host_mb: fp?.mem_host_mb ?? null, age_days: ageDays(z.creation_date, now) }
      }),
    [filtered, footprint, now],
  )
  // footprint colour: vCPU, lighter to heavier across the rows shown
  const heat = useMemo(() => {
    const scale = heatScale(rows.map((r) => r.fp?.vcpu ?? null))
    return (v: number) => scale(v)
  }, [rows])
  const statusCounts = {
    ACTIVE: filteredExceptStatus.filter((z) => z.status === "ACTIVE").length,
    BUILDING: filteredExceptStatus.filter((z) => isInProgressStatus(z.status)).length,
    FAILED: filteredExceptStatus.filter((z) => z.status.endsWith("_FAILED")).length,
  }
  const totals = rows.reduce((a, r) => ({ vcpu: a.vcpu + (r.fp?.vcpu ?? 0), vmem: a.vmem + (r.fp?.vmem_mb ?? 0), host: a.host + (r.fp?.mem_host_mb ?? 0) }), { vcpu: 0, vmem: 0, host: 0 })
  const setStatus = (s: StatusFilter) => {
    setStatusFilter(s)
    if (s === "ALL") setSearchParams({}, { replace: true })
    else setSearchParams({ status: s }, { replace: true })
  }

  const { sorted, sort, setSort, toggleSort } = useSort(rows, "name")
  // Opens in the default view from Preferences; the toggle switches for this visit only
  const defaultView = usePreferencesStore((s) => s.zpodsView)
  const [view, setView] = useState(defaultView)
  // A table row's cards, as in the List view: the zPod's summary from its Networks cell (under the
  // cursor), and a building zPod's progress from anywhere else on its row. The summary card counts
  // as the networks: it is rendered inside the row
  const netCard = useCursorCard()
  const buildCard = useRowHoverCard("[data-zpod-networks], [data-zpod-card]")

  const [endpointCount, setEndpointCount] = useState<number | null>(null)
  // every active endpoint in maintenance: Create is blocked, with the names on hover
  const [blockedBy, setBlockedBy] = useState<Endpoint[]>([])

  const columnDefaults = useMemo<Record<ColumnKey, boolean>>(() => ({
    profile: true,
    endpoint: true,
    networks: true,
    owners: true,
    footprint: true,
    age: true,
    components: true,
  }), [])

  const [columns, setColumns] = useState<Record<ColumnKey, boolean>>(columnDefaults)
  const [prefsLoaded, setPrefsLoaded] = useState(false)

  // Load saved prefs once we know the user AND endpoint count
  useEffect(() => {
    if (!user?.username || endpointCount === null) return
    const prefs = loadColumnPrefs(user.username, columnDefaults)
    setColumns(prefs)
    setPrefsLoaded(true)
  }, [user?.username, endpointCount, columnDefaults])

  const toggleColumn = (key: ColumnKey) => {
    setColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      if (user?.username) saveColumnPrefs(user.username, next)
      return next
    })
  }

  // The filters in the toolbar, the same for the table and the list
  const listFilters = [
    { label: "Profile", value: profileFilter, onChange: setProfileFilter, options: allProfiles, searchable: true },
    { label: "Endpoint", value: endpointFilter, onChange: setEndpointFilter, options: allEndpoints },
    { label: "Owner", value: ownerFilter, onChange: setOwnerFilter, options: allOwners },
  ]

  const visibleCount = 2 + Object.values(columns).filter(Boolean).length // Name + Actions/Status are always shown; + toggled cols

  const loadZpods = useCallback(() => {
    fetchZpods().then((z) => {
      setZpods(z)
      setNow(Date.now())
    }).catch(() => {})
    fetchZpodFootprint().then((f) => setFootprint(new Map(f.map((x) => [x.zpod_id, x])))).catch(() => {})
  }, [fetchZpods, fetchZpodFootprint])

  const loadProfiles = useCallback(() => {
    fetchProfiles().then(setProfiles).catch(() => {})
  }, [fetchProfiles])

  useEffect(() => {
    Promise.all([fetchZpods(), fetchProfiles(), fetchEndpoints()])
      .then(([z, p, eps]) => {
        setZpods(z)
        setProfiles(p)
        setEndpointCount(eps.length)
        const live = eps.filter((e) => e.status !== "DELETED")
        setBlockedBy(live.length && live.every((e) => e.status === "MAINTENANCE") ? live : [])
        setT0ByEndpoint(new Map(eps.map((e) => [e.id, e.endpoints.network.t0])))
      })
      .catch(() => toast.error("Failed to fetch zpods"))
      .finally(() => setLoading(false))
    fetchZpodFootprint().then((f) => setFootprint(new Map(f.map((x) => [x.zpod_id, x])))).catch(() => {})
  }, [fetchZpods, fetchProfiles, fetchEndpoints, fetchZpodFootprint])

  const loadAll = useCallback(() => {
    loadZpods()
    // Only re-fetch profiles during polling if any zpod is in a transitional state
    if (zpods.some((z) => isInProgressStatus(z.status))) {
      loadProfiles()
    }
  }, [loadZpods, loadProfiles, zpods])

  usePolling(loadAll)

  const handleCopyPassword = async (zpod: Zpod) => {
    if (!zpod.password) {
      toast.error("No password available")
      return
    }
    const ok = await copyToClipboard(zpod.password)
    if (ok) {
      toast.success("Password copied")
    } else {
      toast.error("Failed to copy password")
    }
  }

  const handleDestroy = async () => {
    if (!destroyTarget) return
    setDestroying(true)
    try {
      await deleteZpod(destroyTarget.id)
      toast.success(`Destroying zpod "${destroyTarget.name}"`)
      setDestroyTarget(null)
      loadAll()
    } catch (err) {
      toast.error(`Failed to destroy zpod "${destroyTarget.name}"`, { description: apiErrorDetail(err) })
    } finally {
      setDestroying(false)
    }
  }

  /** Build a map of profile name -> total component count */
  const profileComponentCounts = new Map<string, number>()
  /** Map of profile name -> raw step structure (serial/parallel) */
  const profileStepsMap = new Map<string, (ProfileItem | ProfileItem[])[]>()
  for (const p of profiles) {
    const items = flattenProfileItems(p.profile)
    profileComponentCounts.set(p.name, items.length)
    profileStepsMap.set(p.name, p.profile)
  }

  if (loading || !prefsLoaded) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">zPods</h1>
          <Badge variant="outline">{sorted.length === zpods.length ? `${zpods.length} total` : `${sorted.length} / ${zpods.length}`}</Badge>
        </div>
        <div className="flex items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Filter zpods..."
            className="pl-8"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
          <div className="flex rounded-md border p-0.5" role="group" aria-label="View">
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <IconTooltip key={id} label={`${label} view`}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-pressed={view === id}
                  aria-label={`${label} view`}
                  onClick={() => setView(id)}
                  className={cn("h-7 gap-1.5 px-2.5 text-xs", view === id ? "bg-[#89b4fa]/15 text-foreground" : "text-muted-foreground")}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Button>
              </IconTooltip>
            ))}
          </div>
          {/* Column visibility: the table's columns, and what the list's rows show */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Settings2 className="mr-1 h-3 w-3" />
                Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{view === "table" ? "Toggle columns" : "Show in each row"}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {OPTIONAL_COLUMNS.map((col) => (
                <DropdownMenuCheckboxItem
                  key={col.key}
                  checked={columns[col.key]}
                  onCheckedChange={() => toggleColumn(col.key)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {col.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {blockedBy.length ? (
            <MaintenanceButton endpoints={blockedBy} label="Create" />
          ) : (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="mr-1 h-3 w-3" />
              Create
            </Button>
          )}
        </div>
      </div>

      {/* Status tiles filter the list (?status=); the totals follow every filter */}
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(
          [
            ["ACTIVE", "Active", "#a6e3a1"],
            ["BUILDING", "In progress", "#89b4fa"],
            ["FAILED", "Failed", "#f38ba8"],
          ] as const
        ).map(([key, label, color]) => {
          const these = filteredExceptStatus.filter((z) =>
            key === "ACTIVE" ? z.status === "ACTIVE" : key === "BUILDING" ? isInProgressStatus(z.status) : z.status.endsWith("_FAILED"),
          )
          return (
            <StatTile
              key={key}
              label={label}
              color={color}
              value={statusCounts[key]}
              caption={statusFilter === key ? "filtering · click to show all" : "click to filter"}
              onClick={() => setStatus(statusFilter === key ? "ALL" : key)}
              className={cn(statusFilter === key && SELECTED_TILE)}
              bar={{
                value: these.length,
                of: Math.max(1, filteredExceptStatus.length),
                hint: (
                  <HintTree
                    title={`${label} · ${these.length} of ${filteredExceptStatus.length}`}
                    items={these.slice(0, 12).map((z) => ({ key: String(z.id), label: <ZpodLink zpod={z} />, value: <span className="font-normal text-muted-foreground">{z.profile}</span>, color }))}
                  />
                ),
              }}
            />
          )
        })}
        <StatTile
          label="vCPU allocated"
          color="#cba6f7"
          value={totals.vcpu}
          caption={`powered on, ${rows.length} zPod${rows.length === 1 ? "" : "s"} shown`}
          hint={
            <HintTree
              title="vCPU per zPod"
              items={[...rows]
                .filter((r) => r.fp)
                .sort((a, b) => (b.fp?.vcpu ?? 0) - (a.fp?.vcpu ?? 0))
                .slice(0, 12)
                .map((r) => ({ key: String(r.id), label: <ZpodLink zpod={r} />, value: <span style={{ color: heat(r.fp!.vcpu) }}>{r.fp!.vcpu} vCPU</span> }))}
            />
          }
        />
        <StatTile
          label="Memory"
          color="#94e2d5"
          value={Math.round(totals.vmem / 1024)}
          unit="GB"
          caption={`${Math.round(totals.host / 1024)} GB consumed on the hosts`}
          bar={{ value: totals.host, of: totals.vmem || 1, hint: <HintCard title="Memory, zPods shown" rows={[{ label: "allocated", value: gbOf(totals.vmem) }, { label: "consumed on the hosts", value: gbOf(totals.host), color: "#94e2d5" }]} /> }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {listFilters.map((f) =>
            f.options.length <= 1 ? null : f.searchable ? (
              // a long list (profiles): the same picker with a search box as zPod create's Profile
              <SearchPicker
                key={f.label}
                options={[{ value: "ALL", label: `All ${f.label.toLowerCase()}s` }, ...f.options.map((opt) => ({ value: opt, label: opt }))]}
                value={f.value}
                onChange={f.onChange}
                display={f.value === "ALL" ? undefined : `${f.label}: ${f.value}`}
                noun={f.label.toLowerCase()}
                compact
                ariaLabel={f.label}
                className={cn("gap-1.5", f.value !== "ALL" && "border-[#89b4fa]/50 bg-[#89b4fa]/10")}
              />
            ) : (
              <Select key={f.label} value={f.value} onValueChange={f.onChange}>
                <SelectTrigger
                  className={cn("h-8 w-auto gap-1.5 text-xs", f.value !== "ALL" && "border-[#89b4fa]/50 bg-[#89b4fa]/10")}
                  aria-label={f.label}
                >
                  <SelectValue>{f.value === "ALL" ? `All ${f.label.toLowerCase()}s` : `${f.label}: ${f.value}`}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All {f.label.toLowerCase()}s</SelectItem>
                  {f.options.map((opt) => (
                    <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )
          )}
          {/* One control: the focus ring goes around both parts, as each part's own would stop at
              the seam and run under the other */}
          <div className="flex items-center rounded-md ring-offset-background has-[:focus]:ring-2 has-[:focus]:ring-ring has-[:focus]:ring-offset-2">
            <Select value={sort.key} onValueChange={(key) => setSort({ key, direction: sort.direction })}>
              <SelectTrigger className="h-8 w-auto gap-1.5 rounded-r-none text-xs focus:ring-0 focus:ring-offset-0" aria-label="Sort by">
                <span className="text-muted-foreground">Sort</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_FIELDS.map((f) => (
                  <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <IconTooltip label={sort.direction === "asc" ? "Ascending" : "Descending"}>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-l-none border-l-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                aria-label={sort.direction === "asc" ? "Sorted ascending, switch to descending" : "Sorted descending, switch to ascending"}
                onClick={() => setSort({ key: sort.key, direction: sort.direction === "asc" ? "desc" : "asc" })}
              >
                {sort.direction === "asc" ? <ArrowUpNarrowWide className="h-3.5 w-3.5" /> : <ArrowDownWideNarrow className="h-3.5 w-3.5" />}
              </Button>
            </IconTooltip>
          </div>
        </div>
      </div>

      <ZpodCreateDialog
        open={showCreate}
        onOpenChange={setShowCreate}
        onCreateComplete={loadAll}
      />

      <ConfirmationDialog
        open={!!destroyTarget}
        onOpenChange={(open) => !open && setDestroyTarget(null)}
        title="Destroy zPod"
        description={<>Are you sure you want to destroy{" "}<span className="font-semibold">{destroyTarget?.name}</span>? This action cannot be undone.</>}
        onConfirm={handleDestroy}
        loading={destroying}
        confirmText="Destroy"
      />

      {view === "list" ? (
        sorted.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              {zpods.length === 0 ? "No zpods found" : "No zpods match these filters"}
            </CardContent>
          </Card>
        ) : (
          <ZpodListView
            zpods={sorted}
            profileSteps={profileStepsMap}
            t0ByEndpoint={t0ByEndpoint}
            user={user}
            onCopyPassword={handleCopyPassword}
            onDestroy={setDestroyTarget}
            columns={columns}
            heat={heat}
            oldDays={oldDays}
          />
        )
      ) : (
      <Card>
        <CardContent className="p-0">
          {zpods.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No zpods found
            </p>
          ) : (
            <Table
              // Tighter cells than the default (px-3, not p-4 all round), as on the Components page;
              // the cells with their own padding (actions, the progress bar) keep it with !
              className="text-[13px] [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle [&_th]:h-10 [&_th]:px-3 [&_th]:text-xs [&_th]:font-medium"
            >
              <TableHeader>
                <TableRow>
                  <SortableHead label="zPod" sortKey="name" sort={sort} onToggle={toggleSort} className="whitespace-nowrap" />
                  <SortableHead label="Status" sortKey="status" sort={sort} onToggle={toggleSort} className="whitespace-nowrap" />
                  {OPTIONAL_COLUMNS.map((col) => {
                    if (!columns[col.key]) return null
                    return (
                      <SortableHead
                        key={col.key}
                        label={col.label}
                        sortKey={col.sortKey}
                        sort={sort}
                        onToggle={toggleSort}
                        className={cn("whitespace-nowrap", col.breakpoint, (col.key === "footprint" || col.key === "age") && "text-[#cba6f7]")}
                      />
                    )
                  })}
                  <TableHead className="whitespace-nowrap w-px text-right !pl-0 !pr-2.5">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((zpod) => {
                  const totalFromProfile = profileComponentCounts.get(zpod.profile) ?? 0
                  const showProgress = zpodShowsProgress(zpod, totalFromProfile)
                  const pct = zpodBuildPct(zpod, totalFromProfile)
                  const deployedComponents = zpod.components ?? []
                  const profileSteps = profileStepsMap.get(zpod.profile) ?? []
                  const deployedByUid = groupDeployedByUid(deployedComponents)
                  const hoverRows = buildHoverRows(profileSteps)
                  return (
                    <React.Fragment key={zpod.id}>
                      <HoverCard {...buildCard.root(zpod.id)}>
                      <HoverCardTrigger asChild {...buildCard.trigger()}>
                      <TableRow className={showProgress ? "border-b-0" : ""}>
                        <TableCell className="whitespace-nowrap">
                          <button
                            className="font-semibold text-[#89b4fa] hover:underline text-left"
                            onClick={() => navigate(`/zpods/${zpod.id}`)}
                          >
                            {zpod.name}
                          </button>
                          <div className="font-mono text-[11px] text-[#7f849c]">
                            {zpod.domain}
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <StatHint
                            hint={
                              <HintCard
                                title={zpod.status}
                                rows={[
                                  { label: "since", value: zpod.last_modified_date ? formatDateTime(zpod.last_modified_date) : "—" },
                                  { label: "created", value: formatDateTime(zpod.creation_date) },
                                  ...(zpod.status.endsWith("_FAILED") ? [{ label: "", value: "Activity tab: the failed step and its error" }] : []),
                                ]}
                              />
                            }
                          >
                            <StatusBadge status={zpod.status} />
                          </StatHint>
                        </TableCell>
                        {columns.profile && (
                          <TableCell className="hidden md:table-cell whitespace-nowrap">
                            <ProfileLink name={zpod.profile} />
                          </TableCell>
                        )}

                        {columns.components && (
                          <TableCell className="hidden lg:table-cell">
                            <div className="flex max-w-[260px] flex-wrap gap-1">
                              {componentChips(zpod, profileStepsMap.get(zpod.profile) ?? []).map((chip) => (
                                <ComponentChip key={chip.uid} chip={chip} building={isInProgressStatus(zpod.status)} />
                              ))}
                            </div>
                          </TableCell>
                        )}

                        {columns.networks && (
                          <TableCell className="hidden xl:table-cell whitespace-nowrap text-xs text-muted-foreground">
                            {zpod.networks?.length ? (
                              // The card hangs off a box inside the cell: as a child of the row,
                              // its wrapper would count as a cell and shift the columns
                              <HoverCard onOpenChange={netCard.onOpenChange}>
                                <HoverCardTrigger asChild onPointerMove={netCard.onPointerMove}>
                                  <div data-zpod-networks className="flex cursor-default flex-col gap-1">
                                    <ZpodNetworksSummary zpod={zpod} />
                                  </div>
                                </HoverCardTrigger>
                                <ZpodDetails
                                  zpod={zpod}
                                  t0={zpod.endpoint ? t0ByEndpoint.get(zpod.endpoint.id) : undefined}
                                  alignOffset={netCard.alignOffset}
                                />
                              </HoverCard>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}

                        {columns.footprint && (
                          <TableCell className="hidden lg:table-cell whitespace-nowrap">
                            <FootprintCell fp={zpod.fp} heat={heat} />
                          </TableCell>
                        )}

                        {columns.age && (
                          <TableCell className="hidden md:table-cell whitespace-nowrap">
                            <AgeCell zpod={zpod} days={zpod.age_days} oldDays={oldDays} />
                          </TableCell>
                        )}

                        {columns.owners && (
                          <TableCell className="hidden xl:table-cell whitespace-nowrap">
                            <OwnerLinks zpod={zpod} />
                          </TableCell>
                        )}

                        {columns.endpoint && (
                          <TableCell className="hidden 3xl:table-cell whitespace-nowrap">
                            <EndpointLink endpoint={zpod.endpoint} />
                          </TableCell>
                        )}

                        <TableCell className="text-right !pl-0 !pr-2.5">
                          <div className="flex items-center gap-1">
                            <IconTooltip label="Copy password">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-[#a6adc8]"
                                onClick={() => handleCopyPassword(zpod)}
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </Button>
                            </IconTooltip>
                            <IconTooltip label="View details">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-[#a6adc8]"
                                onClick={() => navigate(`/zpods/${zpod.id}`)}
                              >
                                <Info className="h-3.5 w-3.5 text-[#89b4fa]" />
                              </Button>
                            </IconTooltip>
                            {isZpodMaintainer(zpod, user) && (
                              <IconTooltip label="Destroy">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-[#f38ba8] hover:text-[#f38ba8]"
                                  onClick={() => setDestroyTarget(zpod)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </IconTooltip>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      </HoverCardTrigger>
                      {/* Only a building zPod's row opens a card: its progress, under the cursor */}
                      {showProgress && (
                        <BuildProgressHoverContent
                          setupStatus={zpodSetupStatus(zpod)}
                          creationDate={zpod.creation_date}
                          pct={pct}
                          hoverRows={hoverRows}
                          deployedByUid={deployedByUid}
                          side="bottom"
                          align="start"
                          alignOffset={buildCard.alignOffset}
                        />
                      )}
                      </HoverCard>
                      {showProgress && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={visibleCount + 1} className="!p-0">
                            <Progress value={pct} className="h-1 w-full rounded-none" />
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  )
}
