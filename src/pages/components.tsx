import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { apiErrorDetail, cn, displayTimeZone } from "@/lib/utils"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { SortableHead } from "@/components/sortable-head"
import { Skeleton } from "@/components/ui/skeleton"
import { ComponentUploadDialog } from "@/components/component-upload-dialog"
import { toast } from "sonner"
import { Search, Upload, AlertTriangle, Loader2, Layers, Download, Trash2, ChevronRight, RotateCcw } from "lucide-react"
import { TreeConnector, TreeTrunk } from "@/components/tree-trunk"
import { useAuthStore } from "@/stores/auth-store"
import type { ComponentFull, Profile, ProfileItem } from "@/types"
import { StatusBadge } from "@/components/status-badge"
import { statusClasses } from "@/lib/status-colors"
import { getComponentHex } from "@/lib/component-colors"
import { timeAgo } from "@/lib/zpod-utils"
import { Checkbox } from "@/components/ui/checkbox"
import { SELECTED_TILE, StatTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { downloadRate, formatSpeed } from "@/lib/download"
import { formatDuration, formatGb } from "@/lib/stats"
import { compareVersions, isDownloadable } from "@/lib/versions"
import { useBroadcomToken } from "@/hooks/use-broadcom-token"
import { formatDateTime } from "@/lib/utils"
import { useNavigate } from "react-router"
import type { LibraryComponentUsage } from "@/types"
import { usePreferencesStore } from "@/stores/preferences-store"

function DownloadProgressBar({ percent, comp }: { percent: number; comp?: ComponentFull }) {
  const clamped = Math.max(0, Math.min(100, percent))
  const rate = comp ? downloadRate(comp) : null
  return (
    <div className="space-y-0.5">
    <div
      className="inline-flex w-44 items-center gap-1.5 text-xs font-semibold text-[#89b4fa]"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <Download className="h-3.5 w-3.5 shrink-0 animate-pulse" />
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#89b4fa]/20">
        <div
          className="h-full rounded-full bg-[#89b4fa] transition-[width] duration-500 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="shrink-0 tabular-nums">{clamped}%</span>
    </div>
    {/* speed and time left only, centred under the bar and as wide as it */}
    {rate && (rate.speed != null || rate.eta != null) && (
      <div className="w-44 truncate text-center text-[10px] tabular-nums text-muted-foreground">
        {[rate.speed != null && formatSpeed(rate.speed), rate.eta != null && formatDuration(rate.eta)].filter(Boolean).join(" · ")}
      </div>
    )}
    </div>
  )
}

const ACCESS = {
  open: { label: "open", color: "#a6e3a1", hint: "Plain https: downloads without credentials" },
  broadcom_token: { label: "Broadcom token", color: "#89b4fa", hint: "On the Broadcom depot: needs the zpodfactory_broadcom_download_token setting" },
  unsupported: { label: "unsupported", color: "#f38ba8", hint: "Not https (customerconnect, …): the downloader cannot fetch it; update the library component or upload the file" },
} as const

/** How the component's file is fetched, from its library JSON: open https, the Broadcom depot
 *  (with a warning when the token is not set), or an engine the downloader no longer supports */
function DownloadAccess({ c, tokenSet }: { c: ComponentFull; tokenSet: boolean | null }) {
  if (!c.download_access) return <span className="text-muted-foreground">—</span>
  const a = ACCESS[c.download_access]
  const missingToken = c.download_access === "broadcom_token" && tokenSet === false
  return (
    <StatHint hint={<span className="block">{missingToken ? "On the Broadcom depot, and zpodfactory_broadcom_download_token is not set: downloads will fail until it is" : a.hint}</span>}>
      <span className="inline-flex items-center gap-1.5 text-xs">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: missingToken ? "#f9e2af" : a.color }} />
        <span className={c.download_access === "unsupported" ? "text-muted-foreground" : undefined}>{a.label}</span>
        {missingToken && <span className="text-[#f9e2af]">· no token</span>}
      </span>
    </StatHint>
  )
}

/** Per failure, what it most likely means and what to do: the engine keeps only the code, not wget's error */
const FAILED_HINTS: Record<string, string> = {
  FAILED_AUTHENTICATION: "The source refused the download (401/403): set or renew zpodfactory_broadcom_download_token in Settings, then Retry.",
  FAILED_NOT_ENTITLED: "The account behind the token is not entitled to this file. Download it where you are entitled and Upload it here.",
  FAILED_NOT_FOUND: "The source answered 404: this file is no longer on the depot at that link. Download it from where it is still offered and Upload it here.",
  FAILED_CHECKSUM: "The file arrived but its checksum does not match the library's: Retry, and if it fails again Upload a known-good copy.",
  FAILED_UNSUPPORTED_ENGINE: "The library entry uses a download engine the factory no longer supports (https only). Upload the file instead.",
  FAILED_UNKNOWN:
    "The source did not serve the file: it may have been moved or removed from the depot, or the link has expired. Retry once; if it fails again, download it yourself and Upload it. The engine log of the run has the exact error.",
}

function DownloadStatusBadge({ downloadStatus, comp, onRetry, onDismiss, onUpload }: { downloadStatus: string; comp?: ComponentFull; onRetry?: () => void; onDismiss?: () => void; onUpload?: () => void }) {
  const pct = Number(downloadStatus)
  if (!isNaN(pct)) {
    return <DownloadProgressBar percent={pct} comp={comp} />
  }
  const labelMap: Record<string, string> = {
    SCHEDULED: "Scheduled",
    VERIFYING_CHECKSUM: "Verifying Checksum",
    DOWNLOAD_COMPLETED: "Download Completed",
  }
  // A failure stays short, so the column stays narrow: its reason (FAILED_NOT_ENTITLED → "not
  // entitled") is on hover
  const failed = downloadStatus.startsWith("FAILED_")
  const label = failed ? "Failed" : (labelMap[downloadStatus] ?? downloadStatus)
  const reason = failed ? `Download failed: ${downloadStatus.slice(7).replace(/_/g, " ").toLowerCase()}` : undefined
  const isProgress = downloadStatus === "SCHEDULED" || downloadStatus === "VERIFYING_CHECKSUM"
  const colorClass = downloadStatus.startsWith("FAILED_")
    ? statusClasses(downloadStatus)
    : downloadStatus === "DOWNLOAD_COMPLETED"
    ? statusClasses("ACTIVE")
    : downloadStatus === "SCHEDULED"
      ? statusClasses("PENDING")
      : statusClasses("DOWNLOADING")
  const badge = (
    <Badge variant="outline" className={`gap-1 ${colorClass}`}>
      {isProgress && <Loader2 className="h-3 w-3 animate-spin" />}
      {downloadStatus === "VERIFYING_CHECKSUM" ? "Checking checksum" : label}
    </Badge>
  )
  if (!failed) return downloadStatus === "VERIFYING_CHECKSUM" ? <StatHint hint="Download done; its checksum is being verified before the component turns active">{badge}</StatHint> : badge
  return (
    <span className="inline-flex items-center gap-2">
      <StatHint
        hint={<HintCard title={reason} rows={[...(FAILED_HINTS[downloadStatus] ? [{ label: "", value: FAILED_HINTS[downloadStatus] }] : []), ...(comp?.filename ? [{ label: "upload as", value: comp.filename }] : []), { label: "status", value: downloadStatus }]} />}
      >
        {badge}
      </StatHint>
      {onRetry && (
        <button type="button" onClick={onRetry} className="text-xs font-medium text-[#89b4fa] hover:underline">
          Retry
        </button>
      )}
      {onUpload && (
        <button type="button" onClick={onUpload} className="text-xs font-medium text-[#89b4fa] hover:underline">
          Upload
        </button>
      )}
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
          Dismiss
        </button>
      )}
    </span>
  )
}

const STATUS_FILTERS = ["ALL", "ACTIVE", "IN_PROGRESS", "FAILED"] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]
const inProgress = (ds: string | null) => !!ds && (ds === "SCHEDULED" || ds === "VERIFYING_CHECKSUM" || ds === "DOWNLOADING" || !isNaN(Number(ds)))

/** The component's card: what it is, its default size, checksum, where it comes from */
function ComponentInfo({ c, commit }: { c: ComponentFull; commit?: string | null }) {
  const sz = c.default_sizing
  return (
    <HintCard
      title={<span className="font-mono">{c.component_uid}</span>}
      rows={[
        { label: "", value: c.component_description || "—" },
        { label: "type", value: c.component_name },
        ...(c.component_url
          ? [{
              label: "product page",
              value: (
                <a href={c.component_url} target="_blank" rel="noreferrer" className="text-[#89b4fa] hover:underline">
                  {c.component_url.replace(/^https?:\/\//, "")}
                </a>
              ),
            }]
          : []),
        ...(sz ? [{ label: `default sizing (${sz.source})`, value: `${sz.vcpu ?? "?"} vCPU · ${sz.vmem ?? "?"} GB · ${sz.vnics ?? "?"} NICs${sz.vdisks?.length ? ` · ${sz.vdisks.join("+")} GB` : ""}` }] : []),
        ...(c.file_size_bytes ? [{ label: "on disk", value: formatGb(c.file_size_bytes / 2 ** 30) }] : []),
        { label: "file", value: c.filename },
        { label: "checksum", value: c.file_checksum },
        { label: "library", value: `${c.library_name}${commit ? ` @ ${commit.slice(0, 7)}` : ""}` },
      ]}
    />
  )
}

export function ComponentsPage() {
  const { fetchComponents, fetchProfiles, enableComponent, disableComponent, fetchStatsLibrary, fetchLibrariesState, dismissLibraryFailure } = useApi()
  const navigate = useNavigate()
  const [usage, setUsage] = useState<Map<string, LibraryComponentUsage>>(new Map())
  const [commits, setCommits] = useState<Map<string, string | null>>(new Map())
  const [grouped, setGrouped] = useState(() => usePreferencesStore.getState().componentsGrouped)
  const tokenSet = useBroadcomToken()
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [bulk, setBulk] = useState<"enable" | "disable" | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const { user } = useAuthStore()
  const isSuperadmin = user?.superadmin ?? false
  const [components, setComponents] = useState<ComponentFull[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  // ?library= (from the Libraries page) opens on that library's components, all of them;
  // ?status= and ?q= (from the Dashboard) on a status tile and a search
  const [searchParams] = useSearchParams()
  const [filter, setFilter] = useState(() => searchParams.get("q") ?? "")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const st = searchParams.get("status")
    if (st && STATUS_FILTERS.includes(st as StatusFilter)) return st as StatusFilter
    return searchParams.get("library") ? "ALL" : usePreferencesStore.getState().componentsShow
  })
  // A library's name, or ALL: the same kind of filter as the zPods page's profile one
  const [libraryFilter, setLibraryFilter] = useState(() => searchParams.get("library") ?? "ALL")
  const [showUpload, setShowUpload] = useState(false)
  const [toggling, setToggling] = useState<Set<number>>(new Set())
  const [confirmTarget, setConfirmTarget] = useState<ComponentFull | null>(null)
  // Disable even while a profile or a live zPod uses it; unticked each time the dialog opens
  const [force, setForce] = useState(false)

  const loadComponents = useCallback(() => {
    fetchComponents()
      .then(setComponents)
      .catch(() => toast.error("Failed to fetch components"))
      .finally(() => setLoading(false))
  }, [fetchComponents])

  const loadProfiles = useCallback(() => {
    fetchProfiles()
      .then(setProfiles)
      .catch(() => {})
  }, [fetchProfiles])

  useEffect(() => {
    loadComponents()
    loadProfiles()
    const tz = displayTimeZone()
    fetchStatsLibrary("30d", tz)
      .then((l) => setUsage(new Map((l.usage ?? []).map((u) => [u.component_uid, u]))))
      .catch(() => {})
    fetchLibrariesState()
      .then((st) => setCommits(new Map(st.map((x) => [x.name, x.commit_sha]))))
      .catch(() => {})
  }, [loadComponents, loadProfiles, fetchStatsLibrary, fetchLibrariesState])

  usePolling(loadComponents)
  usePolling(loadProfiles, 30)

  // Build a map of component_uid → list of profile names that use it
  const profilesByComponent = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const profile of profiles) {
      const items = profile.profile.flat() as ProfileItem[]
      const uids = new Set(items.map((item) => item.component_uid))
      for (const uid of uids) {
        const list = map.get(uid)
        if (list) list.push(profile.name)
        else map.set(uid, [profile.name])
      }
    }
    return map
  }, [profiles])

  // A deleted component is gone from its library: never listed, counted or offered as a filter
  const visible = components.filter((c) => c.status !== "DELETED")
  const filtered = visible.filter((c) => {
    const matchesText =
      c.component_name.toLowerCase().includes(filter.toLowerCase()) ||
      c.component_uid.toLowerCase().includes(filter.toLowerCase()) ||
      c.component_description.toLowerCase().includes(filter.toLowerCase())
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "ACTIVE" && c.status === "ACTIVE") ||
      (statusFilter === "IN_PROGRESS" && inProgress(c.download_status)) ||
      (statusFilter === "FAILED" && (c.download_status ?? "").startsWith("FAILED_"))
    const matchesLibrary = libraryFilter === "ALL" || c.library_name === libraryFilter
    return matchesText && matchesStatus && matchesLibrary
  })
  const libraries = [...new Set(visible.map((c) => c.library_name).filter(Boolean))].sort((a, b) => a.localeCompare(b))

  const { sorted: sortedAll, sort, toggleSort } = useSort(
    filtered.map((c) => ({ ...c, size_gb: c.file_size_bytes ? c.file_size_bytes / 2 ** 30 : null, deploys_30d: usage.get(c.component_uid)?.deploys_30d ?? 0, in_use: usage.get(c.component_uid)?.in_use ?? 0, last_used: usage.get(c.component_uid)?.last_used ?? null })),
    "component_uid",
  )
  // grouped by name: the newest enabled version (else the newest) heads its group, "+N" folds the rest
  const versionsOf = new Map<string, typeof sortedAll>()
  for (const c of sortedAll) versionsOf.set(c.component_name, [...(versionsOf.get(c.component_name) ?? []), c])
  const heads = new Map<string, number>()
  for (const [name, list] of versionsOf) {
    const byVersion = [...list].sort((a, b) => compareVersions(b.component_version, a.component_version))
    heads.set(name, (byVersion.find((c) => c.status === "ACTIVE") ?? byVersion[0]).id)
  }
  const selectable = isSuperadmin && !grouped
  const toggleFold = (name: string) =>
    setUnfolded((prev) => {
      const n = new Set(prev)
      if (n.has(name)) n.delete(name)
      else n.add(name)
      return n
    })
  // grouped: each type at its first place in the sort, its head first, then its other versions
  const sorted = grouped
    ? [...versionsOf].flatMap(([name, list]) => {
        const head = list.find((c) => heads.get(name) === c.id)!
        return unfolded.has(name) ? [head, ...list.filter((c) => c !== head)] : [head]
      })
    : sortedAll
  const counts = {
    ALL: visible.length,
    ACTIVE: visible.filter((c) => c.status === "ACTIVE").length,
    IN_PROGRESS: visible.filter((c) => inProgress(c.download_status)).length,
    FAILED: visible.filter((c) => (c.download_status ?? "").startsWith("FAILED_")).length,
  }
  const diskGb = visible.reduce((a, c) => a + (c.file_size_bytes ?? 0), 0) / 2 ** 30
  const pickedComps = visible.filter((c) => picked.has(c.id))
  const runBulk = async () => {
    if (!bulk) return
    setBulkBusy(true)
    let ok = 0
    const failed: string[] = []
    for (const c of pickedComps) {
      if ((bulk === "enable") === (c.status === "ACTIVE")) continue
      try {
        if (bulk === "enable") await enableComponent(c.id)
        else await disableComponent(c.id)
        ok++
      } catch (err) {
        failed.push(`${c.component_uid}: ${apiErrorDetail(err)}`)
      }
    }
    setBulkBusy(false)
    setBulk(null)
    setPicked(new Set())
    if (ok) toast.success(`${bulk === "enable" ? "Enabled" : "Disabled"} ${ok} component${ok === 1 ? "" : "s"}`)
    for (const f of failed) toast.error("Not changed", { description: f })
    loadComponents()
  }
  const retry = async (c: ComponentFull) => {
    try {
      await enableComponent(c.id)
      toast.success(`Retrying ${c.component_uid}`)
      loadComponents()
    } catch (err) {
      toast.error(`Could not retry ${c.component_uid}`, { description: apiErrorDetail(err) })
    }
  }
  const dismiss = async (c: ComponentFull) => {
    try {
      await dismissLibraryFailure(c.component_uid)
      toast.success(`Dismissed ${c.component_uid}`, { description: "Disabled; enable it to retry the download." })
      loadComponents()
    } catch (err) {
      toast.error("Could not dismiss", { description: apiErrorDetail(err) })
    }
  }

  const handleToggleConfirmed = async () => {
    if (!confirmTarget) return
    const comp = confirmTarget
    const forced = force
    setConfirmTarget(null)
    setForce(false)
    setToggling((prev) => new Set(prev).add(comp.id))
    try {
      if (comp.status === "ACTIVE") {
        await disableComponent(comp.id, forced)
        toast.success(`"${comp.component_uid}" disabled${forced ? " (forced)" : ""}`)
      } else {
        await enableComponent(comp.id)
        toast.success(`"${comp.component_uid}" enabled`)
      }
      loadComponents()
    } catch (err) {
      // 409 when a profile or a live zPod uses it: its detail names them
      toast.error(`Failed to ${comp.status === "ACTIVE" ? "disable" : "enable"} "${comp.component_uid}"`, { description: apiErrorDetail(err) })
    } finally {
      setToggling((prev) => {
        const next = new Set(prev)
        next.delete(comp.id)
        return next
      })
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Components</h1>
          <Badge variant="outline">{sorted.length} / {visible.length}</Badge>
        </div>
        {isSuperadmin && (
          <Button size="sm" onClick={() => setShowUpload(true)}>
            <Upload className="mr-1 h-3 w-3" />
            Upload
          </Button>
        )}
      </div>

      {/* Status tiles filter the list; disk used opens Metrics */}
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(
          [
            ["ALL", "Available", "#89b4fa", "in the libraries"],
            ["ACTIVE", "Enabled", "#a6e3a1", "deployable"],
            ["IN_PROGRESS", "Downloading", "#cba6f7", "or checking"],
            ["FAILED", "Failed", "#f38ba8", "download failed"],
          ] as const
        ).map(([key, label, color, caption]) => (
          <StatTile
            key={key}
            label={label}
            color={color}
            value={counts[key]}
            caption={statusFilter === key ? "filtering · click All to clear" : caption}
            onClick={() => {
              setStatusFilter(key)
              // All and Enabled are remembered for the next visit; In progress and Failed come and go
              if (key === "ALL" || key === "ACTIVE") usePreferencesStore.getState().setComponentsShow(key)
            }}
            bar={{ value: counts[key], of: Math.max(1, counts.ALL) }}
            className={cn(statusFilter === key && SELECTED_TILE)}
          />
        ))}
        <StatTile label="Disk used" color="#a6e3a1" value={formatGb(diskGb)} caption="downloaded components" action={<span className="text-xs text-[#89b4fa]">details →</span>} onClick={() => navigate("/metrics?tab=overview&focus=library-storage")} />
      </div>

      {selectable && picked.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-[#89b4fa]/40 bg-[#89b4fa]/5 px-3 py-2 text-sm">
          <span>{picked.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => setBulk("enable")}>
            Enable
          </Button>
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => setBulk("disable")}>
            Disable
          </Button>
          <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setPicked(new Set())}>
            Clear
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm min-w-[12rem] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Filter components..."
            className="pl-8"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Checkbox
            checked={grouped}
            onChange={() => {
              // grouped rows stand for a whole component type: no selecting (a bulk disable of a
              // type is too easy a mistake)
              if (!grouped) setPicked(new Set())
              setGrouped(!grouped)
            }}
          />
          group versions
        </label>
        {/* Offered once there is a choice, highlighted while it narrows the list, as on the zPods page */}
        {/* Also while it is set, so a library with nothing left listed (opened from the Libraries
            page) can still be cleared */}
        {(libraries.length > 1 || libraryFilter !== "ALL") && (
          <Select value={libraryFilter} onValueChange={setLibraryFilter}>
            <SelectTrigger
              className={cn("h-8 w-auto gap-1.5 text-xs", libraryFilter !== "ALL" && "border-[#89b4fa]/50 bg-[#89b4fa]/10")}
              aria-label="Library"
            >
              <SelectValue>{libraryFilter === "ALL" ? "All libraries" : `Library: ${libraryFilter}`}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All libraries</SelectItem>
              {(libraries.includes(libraryFilter) || libraryFilter === "ALL" ? libraries : [...libraries, libraryFilter]).map((name) => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {(() => {
          const filtered = filter !== "" || statusFilter !== "ALL" || libraryFilter !== "ALL"
          return (
            <Button
              size="sm"
              variant="outline"
              className={cn("ml-auto gap-1.5", filtered && "border-[#89b4fa]/50 text-foreground hover:bg-[#89b4fa]/10")}
              disabled={!filtered}
              data-hint="Clear the search, status and library filters: every component"
              onClick={() => {
                setFilter("")
                setLibraryFilter("ALL")
                setStatusFilter("ALL")
                usePreferencesStore.getState().setComponentsShow("ALL")
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset filters
            </Button>
          )
        })()}
      </div>

      <Card>
        <CardContent className="p-0">
          {sorted.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No components found
            </p>
          ) : (
            <Table
              // Tighter cells than the default (px-3, not p-4 all round): every column fits a
              // smaller window before the description has to give way entirely
              className="text-[13px] [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle [&_th]:h-10 [&_th]:px-3 [&_th]:text-xs [&_th]:font-medium"
            >
              <TableHeader>
                {/* headers on one line: the Description column takes what the others leave, not their room */}
                <TableRow className="[&>th]:whitespace-nowrap">
                  {selectable && <TableHead className="w-8" />}
                  <SortableHead label="Component" sortKey="component_uid" sort={sort} onToggle={toggleSort} />
                  <SortableHead label="Name" sortKey="component_name" sort={sort} onToggle={toggleSort} className="hidden 3xl:table-cell" />
                  <SortableHead label="Version" sortKey="component_version" sort={sort} onToggle={toggleSort} />
                  <SortableHead label="Library" sortKey="library_name" sort={sort} onToggle={toggleSort} className="hidden lg:table-cell" />
                  <SortableHead label="Download" sortKey="download_access" sort={sort} onToggle={toggleSort} className="hidden lg:table-cell" />
                  {/* The one column that gives way: it takes what the others leave, down to nothing */}
                  <SortableHead label="Description" sortKey="component_description" sort={sort} onToggle={toggleSort} className="hidden w-full max-w-0 overflow-hidden 3xl:table-cell" />
                  <SortableHead label="Size" sortKey="size_gb" sort={sort} onToggle={toggleSort} className="hidden text-right lg:table-cell" />
                  <SortableHead label="Deploys 30 d" sortKey="deploys_30d" sort={sort} onToggle={toggleSort} className="hidden whitespace-nowrap text-right lg:table-cell" />
                  <SortableHead label="In use" sortKey="in_use" sort={sort} onToggle={toggleSort} className="hidden text-right xl:table-cell" />
                  <SortableHead label="Last used" sortKey="last_used" sort={sort} onToggle={toggleSort} className="hidden whitespace-nowrap text-right xl:table-cell" />
                  <SortableHead label="Status" sortKey="status" sort={sort} onToggle={toggleSort} />
                  {isSuperadmin && <TableHead className="w-[80px]">Profiles</TableHead>}
                  {isSuperadmin && <TableHead className="w-[80px] text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((comp) => {
                  const ds = comp.download_status
                  const isTransitioning =
                    ds === "SCHEDULED" ||
                    ds === "VERIFYING_CHECKSUM" ||
                    ds === "DOWNLOADING" ||
                    (!!ds && !isNaN(Number(ds)))
                  // enabling downloads it: a non-https engine (customerconnect, …) can only fail
                  const cannotFetch = comp.status !== "ACTIVE" && comp.download_status !== "COMPLETED" && !isDownloadable(comp, tokenSet)
                  const toggleDisabled = toggling.has(comp.id) || isTransitioning || cannotFetch
                  const isHead = heads.get(comp.component_name) === comp.id
                  const siblings = (versionsOf.get(comp.component_name) ?? []).filter((v) => heads.get(comp.component_name) !== v.id)
                  const versionCount = siblings.length + 1
                  const isLastVersion = siblings.at(-1)?.id === comp.id
                  return (
                  <TableRow key={comp.id} className={cn(grouped && !isHead && "border-t-0 bg-muted/20")}>
                    {selectable && (
                      <TableCell className="w-8">
                        <Checkbox
                          aria-label={`Select ${comp.component_uid}`}
                          checked={picked.has(comp.id)}
                          disabled={toggleDisabled}
                          onChange={() =>
                            setPicked((prev) => {
                              const n = new Set(prev)
                              if (n.has(comp.id)) n.delete(comp.id)
                              else n.add(comp.id)
                              return n
                            })
                          }
                        />
                      </TableCell>
                    )}
                    {grouped && !isHead ? (
                      // a version under its head: the build tree's trunk, a dot and a connector
                      <TableCell className="relative whitespace-nowrap">
                        <div aria-hidden className="absolute inset-y-0 left-[19px] flex">
                          <TreeTrunk last={isLastVersion} />
                        </div>
                        <span className="ml-[9px] flex items-center">
                          <TreeConnector />
                          <StatHint className="ml-1.5" hint={<ComponentInfo c={comp} commit={commits.get(comp.library_name)} />}>
                            <span className="font-mono text-xs text-muted-foreground">{comp.component_uid}</span>
                          </StatHint>
                        </span>
                      </TableCell>
                    ) : (
                      <TableCell className="whitespace-nowrap">
                        <span className="flex items-center gap-1.5">
                          {grouped && (
                            versionCount > 1 ? (
                              <button
                                type="button"
                                aria-expanded={unfolded.has(comp.component_name)}
                                aria-label={`${unfolded.has(comp.component_name) ? "Fold" : "Unfold"} ${comp.component_name}'s versions`}
                                className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-[#45475a] hover:text-foreground"
                                onClick={() => toggleFold(comp.component_name)}
                              >
                                <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", unfolded.has(comp.component_name) && "rotate-90")} />
                              </button>
                            ) : (
                              <span className="w-4 shrink-0" />
                            )
                          )}
                          <StatHint hint={<ComponentInfo c={comp} commit={commits.get(comp.library_name)} />}>
                            <span className="font-semibold" style={{ color: getComponentHex(comp.component_uid) }}>
                              {comp.component_name}
                            </span>
                          </StatHint>
                          {grouped && versionCount > 1 && (
                            <button
                              type="button"
                              onClick={() => toggleFold(comp.component_name)}
                              className="rounded-full bg-[#313244] px-1.5 py-px text-[10px] tabular-nums text-muted-foreground hover:text-foreground"
                            >
                              {versionCount} versions
                            </button>
                          )}
                        </span>
                      </TableCell>
                    )}
                    <TableCell className="hidden whitespace-nowrap font-medium 3xl:table-cell">
                      {comp.component_name}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="font-mono text-xs">{comp.component_version}</span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {comp.library_name}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap lg:table-cell">
                      <DownloadAccess c={comp} tokenSet={tokenSet} />
                    </TableCell>
                    {/* w-full max-w-0: takes the width the other columns leave, so the table fits its
                        card instead of scrolling sideways; the text is capped and truncated, in full
                        on hover */}
                    <TableCell className="hidden w-full max-w-0 text-muted-foreground 3xl:table-cell">
                      {comp.component_description && (
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <div className="max-w-[32rem] cursor-default truncate">{comp.component_description}</div>
                          </HoverCardTrigger>
                          <HoverCardContent
                            side="top"
                            align="start"
                            className="w-max border-[#45475a] bg-[#11111b] px-3 py-2 text-sm"
                          >
                            {comp.component_description}
                          </HoverCardContent>
                        </HoverCard>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">{comp.size_gb == null ? "—" : formatGb(comp.size_gb)}</TableCell>
                    <TableCell className={cn("hidden text-right font-semibold tabular-nums lg:table-cell", !comp.deploys_30d && "text-[#a6e3a1]")}>{comp.deploys_30d}</TableCell>
                    <TableCell className="hidden text-right tabular-nums xl:table-cell">{comp.in_use}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-right xl:table-cell">{comp.last_used ? <StatHint hint={formatDateTime(comp.last_used)}>{timeAgo(comp.last_used)}</StatHint> : "never"}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {/* ACTIVE or INACTIVE, unless a download is under way (its progress) or failed
                          (why it is not active); NOT_STARTED and COMPLETED say nothing more */}
                      {comp.status !== "ACTIVE" && ds && (isTransitioning || ds === "DOWNLOAD_COMPLETED" || ds.startsWith("FAILED_")) ? (
                        <DownloadStatusBadge
                          downloadStatus={ds}
                          comp={comp}
                          onRetry={isSuperadmin ? () => retry(comp) : undefined}
                          onDismiss={isSuperadmin ? () => dismiss(comp) : undefined}
                          onUpload={isSuperadmin ? () => setShowUpload(true) : undefined}
                        />
                      ) : (
                        <StatHint hint={<HintCard title={comp.status} rows={[{ label: "download", value: (ds ?? "not started").toLowerCase() }, { label: "library", value: comp.library_name }]} />}>
                          <StatusBadge status={comp.status} />
                        </StatHint>
                      )}
                    </TableCell>
                    {isSuperadmin && (() => {
                        const names = profilesByComponent.get(comp.component_uid) ?? []
                        if (names.length === 0) {
                          return (
                            <TableCell>
                              <span className="text-[#89b4fa] underline-offset-2 hover:underline">0</span>
                            </TableCell>
                          )
                        }
                        // the whole cell opens the card, not just the number in it
                        return (
                          <HoverCard>
                            <HoverCardTrigger asChild>
                              <TableCell className="group cursor-default">
                                <span className="text-[#89b4fa] underline-offset-2 group-hover:underline">{names.length}</span>
                              </TableCell>
                            </HoverCardTrigger>
                            <HoverCardContent className="min-w-[200px] px-4 py-3 bg-[#11111b] border-[#45475a]" side="left">
                              <p className="text-sm font-bold text-zinc-100">
                                Used in {names.length} profile{names.length > 1 ? "s" : ""}
                              </p>
                              <p className="text-xs font-medium text-zinc-400 mt-4 mb-1">Profiles:</p>
                              <div className="ml-2">
                                {names.map((name, i) => (
                                  <div
                                    key={name}
                                    className="flex items-center min-h-[28px] text-sm"
                                  >
                                    <div className="flex flex-col items-center w-0.5 shrink-0 self-stretch">
                                      <div className={`flex-1 w-full${i === 0 ? "" : " bg-zinc-600/60"}`} />
                                      <span className="h-[5px] w-[5px] rounded-full bg-zinc-400 shrink-0" />
                                      <div className={`flex-1 w-full${i === names.length - 1 ? "" : " bg-zinc-600/60"}`} />
                                    </div>
                                    <span className="w-3.5 border-t border-zinc-500/70 shrink-0" />
                                    <Link
                                      to={`/profiles?profile=${encodeURIComponent(name)}`}
                                      className="flex items-center gap-1.5 ml-1.5 text-zinc-300 hover:text-[#94e2d5] transition-colors"
                                    >
                                      <Layers className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{name}</span>
                                    </Link>
                                  </div>
                                ))}
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        )
                      })()}
                    {isSuperadmin && (
                      <TableCell>
                        <HoverCard>
                          <HoverCardTrigger asChild>
                            <span className="cursor-default">
                              <Button
                                size="sm"
                                variant="outline"
                                className={cn("h-7 px-2.5 text-xs", "text-muted-foreground", comp.status === "ACTIVE" ? "hover:text-[#f38ba8]" : "hover:text-[#a6e3a1]")}
                                disabled={toggleDisabled}
                                onClick={() => setConfirmTarget(comp)}
                              >
                                {comp.status === "ACTIVE" ? "Disable" : "Enable"}
                              </Button>
                            </span>
                          </HoverCardTrigger>
                          <HoverCardContent className="min-w-[260px] px-4 py-3 bg-[#11111b] border-[#45475a]" side="left">
                            <p className="text-sm font-semibold text-zinc-100">
                              {isTransitioning
                                ? "Operation in progress"
                                : cannotFetch
                                  ? "Cannot be downloaded"
                                  : comp.status === "ACTIVE"
                                  ? "Disable component"
                                  : "Enable component"}
                            </p>
                            <p className="text-sm text-zinc-400 mt-1">
                              {isTransitioning
                                ? "Wait for the current operation to complete or fail before toggling again."
                                : cannotFetch
                                  ? comp.download_access === "broadcom_token"
                                    ? "Its file is on the Broadcom depot: set zpodfactory_broadcom_download_token in Settings first."
                                    : `Its library JSON uses the ${comp.download_engine} download engine; only https is supported. Update the library component, or upload the file.`
                                  : comp.status === "ACTIVE"
                                  ? "Disable and delete the component file from disk."
                                  : "Attempt automatic download of the component."}
                            </p>
                          </HoverCardContent>
                        </HoverCard>
                      </TableCell>
                    )}
                  </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!bulk} onOpenChange={(o) => !o && !bulkBusy && setBulk(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulk === "enable" ? "Enable" : "Disable"} {pickedComps.length} component{pickedComps.length === 1 ? "" : "s"}?
            </DialogTitle>
            <DialogDescription>
              {bulk === "enable" ? "Each one downloads and verifies its file." : "Their files are deleted; one a profile or a live zPod uses is refused and reported."}
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border p-2 font-mono text-xs">
            {pickedComps.map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span>{c.component_uid}</span>
                <span className="text-muted-foreground">{c.status.toLowerCase()}</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulk(null)} disabled={bulkBusy}>
              Cancel
            </Button>
            <Button variant={bulk === "disable" ? "destructive" : "default"} onClick={runBulk} disabled={bulkBusy}>
              {bulkBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {bulk === "enable" ? "Enable" : "Disable"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ComponentUploadDialog
        open={showUpload}
        onOpenChange={setShowUpload}
        onUploadComplete={loadComponents}
      />

      {/* Enable / Disable confirmation dialog */}
      <Dialog
        open={!!confirmTarget}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmTarget(null)
            setForce(false)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-yellow-500" />
              {confirmTarget?.status === "ACTIVE" ? "Disable" : "Enable"} component
            </DialogTitle>
            <DialogDescription>
              {confirmTarget?.status === "ACTIVE" ? (
                <>
                  <span className="block">
                    Are you sure you want to disable{" "}
                    <span className="rounded border border-[#89b4fa]/30 bg-[#89b4fa]/10 px-1.5 py-0.5 font-mono font-semibold text-[#89b4fa]">{confirmTarget?.component_uid}</span>
                    {" "}?
                  </span>
                  <span className="mt-2 block">
                    This will remove it from the list of components available for profiles and zpod deployments.
                  </span>
                </>
              ) : (
                <>
                  <span className="block">
                    Are you sure you want to enable{" "}
                    <span className="rounded border border-[#89b4fa]/30 bg-[#89b4fa]/10 px-1.5 py-0.5 font-mono font-semibold text-[#89b4fa]">{confirmTarget?.component_uid}</span>
                    {" "}?
                  </span>
                  <span className="mt-2 block">
                    This will download and verify the component, making it available for use in profiles and zpod deployments.
                  </span>
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmTarget?.status === "ACTIVE" && (
            <div className="flex items-center gap-2 rounded-md border border-[#fab387]/40 bg-[#fab387]/10 px-3 py-2 text-sm text-[#fab387]">
              <Trash2 className="h-4 w-4 shrink-0" />
              <p>The component file will be deleted for space efficiency.</p>
            </div>
          )}
          {confirmTarget?.status === "ACTIVE" && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-sm">
              <Checkbox className="mt-0.5" checked={force} onChange={(e) => setForce(e.target.checked)} />
              <span>
                <span className="block font-medium">Force</span>
                <span className="block text-xs text-muted-foreground">
                  Disable it even if a profile names it or a live zPod uses it. Their next deploy or component add needs the file and fails until it is enabled again.
                </span>
              </span>
            </label>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={toggling.has(confirmTarget?.id ?? -1)}
            >
              Cancel
            </Button>
            <Button
              variant={confirmTarget?.status === "ACTIVE" ? "destructive" : "default"}
              onClick={handleToggleConfirmed}
              disabled={toggling.has(confirmTarget?.id ?? -1)}
            >
              {toggling.has(confirmTarget?.id ?? -1) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {confirmTarget?.status === "ACTIVE" ? (force ? "Force disable" : "Disable") : "Enable"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
