import { useCallback, useEffect, useState } from "react"
import axios from "axios"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { apiErrorDetail, cn } from "@/lib/utils"
import { useAuthStore } from "@/stores/auth-store"
import { Card, CardContent } from "@/components/ui/card"
import { EndpointUsage } from "@/components/endpoint-usage"
import { Badge } from "@/components/ui/badge"
import { EndpointStatusBadge } from "@/components/endpoint-maintenance"
import { timeAgo } from "@/lib/zpod-utils"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import { toast } from "sonner"
import {
  Server,
  Cpu,
  Network,
  Plus,
  KeyRound,
  Trash2,
  Loader2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  Wrench,
} from "lucide-react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { PageTabs } from "@/components/page-tabs"
import { useTabParam } from "@/hooks/use-tab-param"
import { FLASH_CARD, useFlashFocus } from "@/hooks/use-flash-focus"
import { StatTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { formatGb } from "@/lib/stats"
import { formatDateTime } from "@/lib/utils"
import type {
  EndpointFull,
  EndpointPermissionView,
  PermissionGroup,
  User,
  Zpod,
  VsphereInventory,
  NsxInventory,
  InventoryResult,
  VmFolderTreeItem,
  EndpointSummary,
} from "@/types"
import { EndpointCreateDialog } from "@/components/endpoint-create-dialog"
import { EndpointPermissions } from "@/components/endpoint-permissions"
import { EndpointNetworks } from "@/components/endpoint-networks"

// --- Helpers ---

function parseCidrCapacity(networks: string): number | null {
  const m = networks.match(/\/(\d+)$/)
  if (!m) return null
  const prefix = parseInt(m[1], 10)
  if (prefix > 24 || prefix < 1) return null
  return Math.pow(2, 24 - prefix)
}

/** A configuration value: label left, monospace value right, a rule above */
function ConfigRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-border py-2.5 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-mono text-xs">{value}</span>
    </div>
  )
}

// --- Verify Row: shows a read-only field with a green tick or red X ---

function VerifyRow({ label, value, found }: { label: string; value: string; found: boolean | null }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-mono">{value}</span>
        {found !== null && (
          found ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
          )
        )}
      </div>
    </div>
  )
}

// --- Edit/Verify Dialog ---

function EndpointEditDialog({
  endpoint,
  open,
  onOpenChange,
  onSaveComplete,
}: {
  endpoint: EndpointFull
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaveComplete: () => void
}) {
  const { updateEndpointPasswords } = useApi()

  const [computePassword, setComputePassword] = useState("")
  const [networkPassword, setNetworkPassword] = useState("")

  // vSphere verify state
  const [vsphereLoading, setVsphereLoading] = useState(false)
  const [vsphereVersion, setVsphereVersion] = useState("")
  const [vsphereError, setVsphereError] = useState("")
  const [vsphereInventory, setVsphereInventory] = useState<VsphereInventory | null>(null)

  // NSX verify state
  const [nsxLoading, setNsxLoading] = useState(false)
  const [nsxVersion, setNsxVersion] = useState("")
  const [nsxError, setNsxError] = useState("")
  const [nsxInventory, setNsxInventory] = useState<NsxInventory | null>(null)

  const [saving, setSaving] = useState(false)

  // Reset when dialog opens/closes
  useEffect(() => {
    if (open) {
      setComputePassword("")
      setNetworkPassword("")
      setVsphereLoading(false)
      setVsphereVersion("")
      setVsphereError("")
      setVsphereInventory(null)
      setNsxLoading(false)
      setNsxVersion("")
      setNsxError("")
      setNsxInventory(null)
      setSaving(false)
    }
  }, [open])

  // Reset verify state when password changes
  function onComputePasswordChange(e: React.ChangeEvent<HTMLInputElement>) {
    setComputePassword(e.target.value)
    setVsphereInventory(null)
    setVsphereVersion("")
    setVsphereError("")
  }

  function onNetworkPasswordChange(e: React.ChangeEvent<HTMLInputElement>) {
    setNetworkPassword(e.target.value)
    setNsxInventory(null)
    setNsxVersion("")
    setNsxError("")
  }

  async function verifyVsphere() {
    setVsphereLoading(true)
    setVsphereError("")
    setVsphereVersion("")
    setVsphereInventory(null)
    try {
      const res = await axios.post<InventoryResult<VsphereInventory>>("/test/vsphere/inventory", {
        hostname: endpoint.endpoints.compute.hostname,
        username: endpoint.endpoints.compute.username,
        password: computePassword,
      })
      if (res.data.connected && res.data.inventory) {
        setVsphereVersion(res.data.version || "")
        setVsphereInventory(res.data.inventory)
      } else {
        setVsphereError(res.data.error || "Connection failed")
      }
    } catch {
      setVsphereError("Unable to reach test server")
    } finally {
      setVsphereLoading(false)
    }
  }

  async function verifyNsx() {
    setNsxLoading(true)
    setNsxError("")
    setNsxVersion("")
    setNsxInventory(null)
    try {
      const res = await axios.post<InventoryResult<NsxInventory>>("/test/nsx/inventory", {
        hostname: endpoint.endpoints.network.hostname,
        username: endpoint.endpoints.network.username,
        password: networkPassword,
      })
      if (res.data.connected && res.data.inventory) {
        setNsxVersion(res.data.version || "")
        setNsxInventory(res.data.inventory)
      } else {
        setNsxError(res.data.error || "Connection failed")
      }
    } catch {
      setNsxError("Unable to reach test server")
    } finally {
      setNsxLoading(false)
    }
  }

  // Check if endpoint values exist in fetched inventory
  function computeFieldFound(field: string, inventory: VsphereInventory): boolean {
    switch (field) {
      case "datacenter":
        return inventory.datacenters.includes(endpoint.endpoints.compute.datacenter)
      case "resource_pool":
        return inventory.resourcePools.some((r) => r.name === endpoint.endpoints.compute.resource_pool)
      case "storage_datastore":
        return inventory.datastores.some((d) => d.name === endpoint.endpoints.compute.storage_datastore)
      case "vmfolder":
        return findInFolderTree(inventory.vmFolders, endpoint.endpoints.compute.vmfolder)
      default:
        return false
    }
  }

  function findInFolderTree(folders: VmFolderTreeItem[], target: string): boolean {
    for (const f of folders) {
      if (f.name === target) return true
      if (f.children && findInFolderTree(f.children, target)) return true
    }
    return false
  }

  function networkFieldFound(field: string, inventory: NsxInventory): boolean {
    switch (field) {
      case "transportzone":
        return inventory.transportZones.includes(endpoint.endpoints.network.transportzone)
      case "edgecluster":
        return inventory.edgeClusters.includes(endpoint.endpoints.network.edgecluster)
      case "t0":
        return inventory.t0Gateways.includes(endpoint.endpoints.network.t0)
      default:
        return false
    }
  }

  const vsphereVerified = !!vsphereInventory
  const nsxVerified = !!nsxInventory

  const canSave = !!(
    computePassword &&
    networkPassword &&
    vsphereVerified &&
    nsxVerified &&
    !saving
  )

  async function handleSave() {
    if (!canSave) return
    setSaving(true)
    try {
      await updateEndpointPasswords(endpoint.id, {
        endpoints: {
          compute: { password: computePassword },
          network: { password: networkPassword },
        },
      })
      toast.success(`Passwords updated for "${endpoint.name}"`)
      onOpenChange(false)
      onSaveComplete()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update passwords"
      toast.error("Failed to update passwords", { description: msg })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto p-4 gap-3">
        <DialogHeader className="pb-0">
          <DialogTitle className="text-base flex items-center gap-2">
            <KeyRound className="h-4 w-4" />
            Verify & Update Passwords — {endpoint.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Enter new passwords and verify connectivity. All other fields are read-only.
          </DialogDescription>
        </DialogHeader>

        <Separator />

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Compute (vSphere) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 mb-1">
              <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-medium">Compute (vSphere)</span>
              {vsphereVersion && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 ml-auto bg-[#89b4fa]/15 text-[#89b4fa] border-[#89b4fa]/30">{vsphereVersion}</Badge>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Hostname</Label>
              <Input value={endpoint.endpoints.compute.hostname} readOnly className="h-8 text-sm bg-muted/50" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Username</Label>
              <Input value={endpoint.endpoints.compute.username} readOnly className="h-8 text-sm bg-muted/50" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Password *</Label>
              <Input
                type="password"
                value={computePassword}
                onChange={onComputePasswordChange}
                placeholder="Enter new password"
                className="h-8 text-sm"
              />
            </div>

            <Button
              variant="outline"
              size="sm"
              className="w-full h-7 text-xs"
              disabled={!computePassword || vsphereLoading}
              onClick={verifyVsphere}
            >
              {vsphereLoading ? (
                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3 w-3" />
              )}
              {vsphereInventory ? "Re-verify" : "Verify"}
            </Button>

            {vsphereError && (
              <div className="flex items-center gap-1.5">
                <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                <span className="text-xs text-red-500">{vsphereError}</span>
              </div>
            )}

            {vsphereInventory && (
              <div className="space-y-0.5 rounded-md border p-2">
                <VerifyRow label="Datacenter" value={endpoint.endpoints.compute.datacenter} found={computeFieldFound("datacenter", vsphereInventory)} />
                <VerifyRow label="Resource Pool" value={endpoint.endpoints.compute.resource_pool} found={computeFieldFound("resource_pool", vsphereInventory)} />
                <VerifyRow label="Datastore" value={endpoint.endpoints.compute.storage_datastore} found={computeFieldFound("storage_datastore", vsphereInventory)} />
                <VerifyRow label="VM Folder" value={endpoint.endpoints.compute.vmfolder} found={computeFieldFound("vmfolder", vsphereInventory)} />
              </div>
            )}
          </div>

          {/* Network (NSX-T) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 mb-1">
              <Network className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-medium">Network (NSX-T)</span>
              {nsxVersion && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 ml-auto bg-[#89b4fa]/15 text-[#89b4fa] border-[#89b4fa]/30">{nsxVersion}</Badge>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Hostname</Label>
              <Input value={endpoint.endpoints.network.hostname} readOnly className="h-8 text-sm bg-muted/50" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Username</Label>
              <Input value={endpoint.endpoints.network.username} readOnly className="h-8 text-sm bg-muted/50" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Password *</Label>
              <Input
                type="password"
                value={networkPassword}
                onChange={onNetworkPasswordChange}
                placeholder="Enter new password"
                className="h-8 text-sm"
              />
            </div>

            <Button
              variant="outline"
              size="sm"
              className="w-full h-7 text-xs"
              disabled={!networkPassword || nsxLoading}
              onClick={verifyNsx}
            >
              {nsxLoading ? (
                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3 w-3" />
              )}
              {nsxInventory ? "Re-verify" : "Verify"}
            </Button>

            {nsxError && (
              <div className="flex items-center gap-1.5">
                <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                <span className="text-xs text-red-500">{nsxError}</span>
              </div>
            )}

            {nsxInventory && (
              <div className="space-y-0.5 rounded-md border p-2">
                <VerifyRow label="Transport Zone" value={endpoint.endpoints.network.transportzone} found={networkFieldFound("transportzone", nsxInventory)} />
                <VerifyRow label="Edge Cluster" value={endpoint.endpoints.network.edgecluster} found={networkFieldFound("edgecluster", nsxInventory)} />
                <VerifyRow label="T0 Gateway" value={endpoint.endpoints.network.t0} found={networkFieldFound("t0", nsxInventory)} />
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!canSave}>
            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Save Passwords
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// --- Main Page ---

/** An endpoint's subnet pool: the /24s its zPods hold against what the pool holds */
function subnetUse(ep: EndpointFull, zpodCount: number): { used: number; capacity: number | null } {
  return { used: zpodCount, capacity: parseCidrCapacity(ep.endpoints.network.networks) }
}

const ago = (ts: string | null | undefined) => (ts ? formatDateTime(ts) : "never")

/** The last vCenter / NSX connection check, from usage_collect (superadmins) */
function HealthLine({ h }: { h: EndpointSummary["health"] | undefined }) {
  if (!h) return <span className="text-xs text-muted-foreground">Connection not checked yet (checked by usage collection)</span>
  const part = (label: string, ok: boolean | null, version: string | null, error: string | null, partial?: boolean) => (
    <span className="inline-flex items-center gap-1">
      <span className={cn("h-1.5 w-1.5 rounded-full", ok === null ? "bg-[#6c7086]" : !ok ? "bg-[#f38ba8]" : partial ? "bg-[#f9e2af]" : "bg-[#a6e3a1]")} />
      {label} {(version ?? (ok === false ? error : "—"))?.replace(/ build \d+$/, "").replace(/^(\d+\.\d+\.\d+(?:\.\d+)?)\.[\d.]+$/, "$1")}
    </span>
  )
  return (
    <StatHint
      hint={
        <HintCard
          title="Connection check"
          rows={[
            { label: "vCenter", value: h.vcenter_ok === null ? "not checked" : h.vcenter_ok ? `reachable · ${h.vcenter_version ?? ""}` : (h.vcenter_error ?? "unreachable"), color: h.vcenter_ok ? "#a6e3a1" : "#f38ba8" },
            ...(h.vcenter_ok && h.vcenter_partial ? [{ label: "partly read", value: h.vcenter_partial, color: "#f9e2af" }] : []),
            { label: "checked", value: ago(h.vcenter_checked_at) },
            { label: "NSX", value: h.nsx_ok === null ? "not checked" : h.nsx_ok ? `reachable · ${h.nsx_version ?? ""}` : (h.nsx_error ?? "unreachable"), color: h.nsx_ok ? "#a6e3a1" : h.nsx_ok === false ? "#f38ba8" : undefined },
            { label: "checked", value: ago(h.nsx_checked_at) },
            { label: "", value: "vCenter every 5 minutes, NSX every 15, while usage collection is on" },
          ]}
        />
      }
      className="inline-flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground"
    >
      {part("vCenter", h.vcenter_ok, h.vcenter_version, h.vcenter_error, !!h.vcenter_partial)}
      {part("NSX", h.nsx_ok, h.nsx_version, h.nsx_error)}
      <span>checked {h.vcenter_checked_at ? timeAgo(h.vcenter_checked_at) : "never"}</span>
    </StatHint>
  )
}

const loadColor = (pct: number | null | undefined) => (pct == null ? "#7f849c" : pct >= 85 ? "#f38ba8" : pct >= 70 ? "#fab387" : pct >= 50 ? "#f9e2af" : "#a6e3a1")

/** The list card's tiles: load against capacity, zPods, hosts, subnets, contention */
function EndpointTiles({ ep, sum, zpodCount, onOpen }: { ep: EndpointFull; sum: EndpointSummary | undefined; zpodCount: number; onOpen: (tab: string, focus: string) => void }) {
  const navigate = useNavigate()
  const sub = subnetUse(ep, zpodCount)
  const lat = sum?.cpu_latency_max_pct ?? null
  const latColor = lat == null ? "#7f849c" : lat >= 10 ? "#f38ba8" : lat >= 5 ? "#f9e2af" : "#a6e3a1"
  const pctTile = (label: string, v: number | null | undefined, caption: string, hint: React.ReactNode, focus: string) => (
    <StatTile
      label={label}
      color={loadColor(v)}
      value={v == null ? "—" : Math.round(v)}
      unit={v == null ? undefined : "%"}
      caption={caption}
      bar={v == null ? undefined : { value: v, of: 100, hint }}
      onClick={() => onOpen("usage", focus)}
    />
  )
  return (
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
      {pctTile("CPU", sum?.cpu_demand_pct, "demand of capacity", <HintCard title="CPU" rows={[{ label: "demand of the cluster's capacity", value: `${sum?.cpu_demand_pct ?? "—"}%` }, { label: "sampled", value: ago(sum?.sampled_at) }]} />, "cpu")}
      {pctTile("Memory", sum?.mem_consumed_pct, "consumed", <HintCard title="Memory" rows={[{ label: "consumed of the cluster's capacity", value: `${sum?.mem_consumed_pct ?? "—"}%` }]} />, "memory")}
      {pctTile(
        "Datastore",
        sum?.ds_used_pct,
        sum?.ds_capacity_gb ? `used of ${formatGb(sum.ds_capacity_gb)}` : "used",
        <HintCard title={ep.endpoints.compute.storage_datastore} rows={[{ label: "used", value: `${sum?.ds_used_pct ?? "—"}%` }, { label: "capacity", value: sum?.ds_capacity_gb ? formatGb(sum.ds_capacity_gb) : "—" }]} />,
        "storage",
      )}
      <StatTile label="zPods" color="#89b4fa" value={zpodCount} caption="open filtered list" bar={{ value: zpodCount, of: Math.max(zpodCount, sub.capacity ?? zpodCount, 1) }} onClick={() => navigate(`/zpods?endpoint=${encodeURIComponent(ep.name)}`)} />
      <StatTile
        label="Hosts"
        color={sum && sum.hosts_maintenance ? "#f9e2af" : "#a6e3a1"}
        value={sum ? sum.hosts_connected - sum.hosts_maintenance : "—"}
        unit={sum ? `/ ${sum.hosts}` : undefined}
        caption={sum ? (sum.hosts_maintenance ? `${sum.hosts_maintenance} in maintenance` : "all connected") : "not sampled"}
        bar={sum ? { value: sum.hosts_connected - sum.hosts_maintenance, of: Math.max(1, sum.hosts) } : undefined}
        hint={sum ? <HintCard title="Hosts" rows={[{ label: "connected", value: sum.hosts_connected }, { label: "in maintenance", value: sum.hosts_maintenance }, { label: "in the cluster", value: sum.hosts }]} /> : undefined}
        onClick={() => onOpen("usage", "hosts")}
      />
      <StatTile
        label="Subnets"
        color={sub.capacity ? loadColor((sub.used / sub.capacity) * 100) : "#7f849c"}
        value={sub.used}
        unit={sub.capacity ? `/ ${sub.capacity}` : undefined}
        caption="/24 in use of the pool"
        bar={sub.capacity ? { value: sub.used, of: sub.capacity, hint: <HintCard title={`Pool ${ep.endpoints.network.networks}`} rows={[{ label: "/24 held by zPods", value: sub.used }, { label: "/24 in the pool", value: sub.capacity }]} /> } : undefined}
        onClick={() => onOpen("networks", "networks")}
      />
      <StatTile
        label="Contention"
        color={latColor}
        value={lat == null ? "—" : lat.toFixed(1)}
        unit={lat == null ? undefined : "%"}
        caption="worst host CPU latency, 1 h"
        bar={lat == null ? undefined : { value: Math.min(lat, 20), of: 20 }}
        hint={<HintCard title="CPU contention, last hour" rows={[{ label: "worst host", value: sum?.cpu_latency_worst_host ?? "—" }, { label: "CPU latency (ready, co-stop, HT)", value: lat == null ? "—" : `${lat.toFixed(2)}%`, color: latColor }, { label: "", value: "under 5% fine, 10% and over: contention" }]} />}
        onClick={() => onOpen("usage", "contention")}
      />
    </div>
  )
}

/** The data both endpoint pages need, polled */
function useEndpointsData() {
  const { fetchEndpoints, fetchZpods, fetchEndpointsSummary } = useApi()
  const isSuperadmin = useAuthStore((s) => s.user?.superadmin ?? false)
  const [endpoints, setEndpoints] = useState<EndpointFull[]>([])
  const [zpods, setZpods] = useState<Zpod[]>([])
  const [summary, setSummary] = useState<Map<number, EndpointSummary>>(new Map())
  const [loading, setLoading] = useState(true)
  const load = useCallback(() => {
    fetchEndpoints().then(setEndpoints).catch(() => {})
    fetchZpods().then(setZpods).catch(() => {})
    if (isSuperadmin) fetchEndpointsSummary().then((s) => setSummary(new Map(s.map((x) => [x.endpoint_id, x])))).catch(() => {})
  }, [fetchEndpoints, fetchZpods, fetchEndpointsSummary, isSuperadmin])
  useEffect(() => {
    Promise.all([fetchEndpoints().then(setEndpoints), fetchZpods().then(setZpods)])
      .catch(() => toast.error("Failed to fetch endpoints"))
      .finally(() => setLoading(false))
    if (isSuperadmin) fetchEndpointsSummary().then((s) => setSummary(new Map(s.map((x) => [x.endpoint_id, x])))).catch(() => {})
  }, [fetchEndpoints, fetchZpods, fetchEndpointsSummary, isSuperadmin])
  usePolling(load)
  return { endpoints, zpods, summary, loading, reload: load, isSuperadmin }
}

/** Delete, or why it can't be deleted: the zPods still on it */
function DeleteEndpointButton({ ep, epZpods, onDelete }: { ep: EndpointFull; epZpods: Zpod[]; onDelete: (ep: EndpointFull) => void }) {
  if (!epZpods.length)
    return (
      <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => onDelete(ep)}>
        <Trash2 className="h-3.5 w-3.5" />
        Delete
      </Button>
    )
  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <span>
          <Button variant="outline" size="sm" className="gap-1.5" disabled>
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="min-w-[220px] px-3 py-2.5" side="left">
        <p className="text-sm font-semibold">Cannot delete {ep.name}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {epZpods.length} zPod{epZpods.length > 1 ? "s" : ""} deployed on it:
        </p>
        <div className="mt-1.5 space-y-0.5">
          {epZpods.map((z) => (
            <Link key={z.id} to={`/zpods/${z.id}`} className="flex items-center gap-1.5 text-xs text-[#cdd6f4] hover:text-[#94e2d5]">
              <Server className="h-3 w-3 text-[#94e2d5]" />
              {z.name}
            </Link>
          ))}
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}

export function EndpointsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { endpoints, zpods, summary, loading, reload, isSuperadmin } = useEndpointsData()
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const { sorted } = useSort(endpoints, "name")

  // old links (?endpoint=<id>, from before the detail page) open the endpoint's page
  const legacy = searchParams.get("endpoint")
  useEffect(() => {
    if (legacy) navigate(`/endpoints/${legacy}`, { replace: true })
  }, [legacy, navigate])

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Endpoints</h1>
          <Badge variant="outline">{endpoints.length} total</Badge>
          {isSuperadmin && (
            <Button size="sm" className="ml-auto" onClick={() => setCreateDialogOpen(true)}>
              <Plus className="mr-1 h-4 w-4" />
              Add Endpoint
            </Button>
          )}
        </div>

        {endpoints.length === 0 ? (
          <Card>
            <CardContent className="py-8">
              <p className="text-center text-sm text-muted-foreground">No endpoints found</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-8">
            {sorted.map((ep) => {
              const epZpods = zpods.filter((z) => z.endpoint?.id === ep.id)
              const open = (tab: string, focus?: string) =>
                navigate(`/endpoints/${ep.id}${tab === "overview" ? "" : `?tab=${tab}`}${focus ? `&focus=${focus}` : ""}`)
              return (
                <section key={ep.id} id={`endpoint-${ep.id}`} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                      <Link to={`/endpoints/${ep.id}`} className="text-lg font-semibold hover:underline">
                        {ep.name}
                      </Link>
                      <EndpointStatusBadge ep={ep} />
                      <span className="text-[13px] text-muted-foreground">
                        {ep.description || `${ep.endpoints.compute.driver} · ${ep.endpoints.network.driver}`}
                        {summary.get(ep.id)?.hosts ? ` · ${summary.get(ep.id)!.hosts} hosts` : ""}                      </span>
                    </div>
                    {isSuperadmin && (
                      <span className="rounded-md border border-border px-2.5 py-1">
                        <HealthLine h={summary.get(ep.id)?.health} />
                      </span>
                    )}
                  </div>
                  {isSuperadmin ? (
                    <EndpointTiles ep={ep} sum={summary.get(ep.id)} zpodCount={epZpods.length} onOpen={open} />
                  ) : (
                    // Usage figures are superadmin only, and the zPod list only holds the user's own: one true tile
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
                      <StatTile label="Your zPods" color="#89b4fa" value={epZpods.length} caption="open filtered list" onClick={() => navigate(`/zpods?endpoint=${encodeURIComponent(ep.name)}`)} />
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </div>

      <EndpointCreateDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} onCreateComplete={reload} />
    </>
  )
}

const ENDPOINT_TABS = [
  { key: "overview", label: "Overview" },
  { key: "networks", label: "Networks" },
  { key: "usage", label: "Usage" },
  { key: "permissions", label: "Permissions" },
] as const
type EndpointTab = (typeof ENDPOINT_TABS)[number]["key"]

/** One endpoint: its configuration, networks, usage and permissions in tabs (usage and permissions: superadmins) */
export function EndpointDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { deleteEndpoint, setEndpointStatus, fetchEndpointPermissions, fetchUsers, fetchPermissionGroups } = useApi()
  const { endpoints, zpods, summary, loading, reload, isSuperadmin } = useEndpointsData()
  const tabs = ENDPOINT_TABS.filter((t) => isSuperadmin || (t.key !== "usage" && t.key !== "permissions"))
  const [tab, setTab] = useTabParam<EndpointTab>(tabs)
  // The Subnets tile on the list: the usage sections flash from EndpointUsage itself
  const flash = useFlashFocus("focus", tab === "networks" && !loading)
  const [permissions, setPermissions] = useState<EndpointPermissionView[]>([])
  const [allUsers, setAllUsers] = useState<User[]>([])
  const [allGroups, setAllGroups] = useState<PermissionGroup[]>([])
  const [editTarget, setEditTarget] = useState<EndpointFull | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<EndpointFull | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [maintenanceConfirm, setMaintenanceConfirm] = useState(false)
  const [switching, setSwitching] = useState(false)
  const ep = endpoints.find((e) => String(e.id) === id)

  async function handleMaintenance() {
    if (!ep) return
    const to = ep.status === "MAINTENANCE" ? "ACTIVE" : "MAINTENANCE"
    setSwitching(true)
    try {
      await setEndpointStatus(ep.id, to)
      toast.success(to === "MAINTENANCE" ? `${ep.name} is in maintenance` : `${ep.name} is out of maintenance`)
      reload()
    } catch (err) {
      toast.error("Failed to change maintenance", { description: apiErrorDetail(err) })
    } finally {
      setSwitching(false)
      setMaintenanceConfirm(false)
    }
  }

  const loadAccess = useCallback(() => {
    if (!isSuperadmin || !id) return
    fetchEndpointPermissions(Number(id)).then(setPermissions).catch(() => {})
    fetchUsers().then(setAllUsers).catch(() => {})
    fetchPermissionGroups().then(setAllGroups).catch(() => {})
  }, [isSuperadmin, id, fetchEndpointPermissions, fetchUsers, fetchPermissionGroups])
  useEffect(() => {
    loadAccess()
  }, [loadAccess])

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteEndpoint(deleteTarget.id)
      toast.success(`Endpoint "${deleteTarget.name}" deleted`)
      navigate("/endpoints")
    } catch (err: unknown) {
      toast.error("Failed to delete endpoint", { description: err instanceof Error ? err.message : undefined })
    } finally {
      setDeleting(false)
      setDeleteTarget(null)
    }
  }

  if (loading) return <Skeleton className="h-64" />
  if (!ep)
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          No endpoint {id}. <Link to="/endpoints" className="text-primary hover:underline">All endpoints</Link>
        </CardContent>
      </Card>
    )
  const epZpods = zpods.filter((z) => z.endpoint?.id === ep.id)
  const sum = summary.get(ep.id)
  const value = (v: string, hint?: React.ReactNode) => (hint ? <StatHint hint={hint}>{v}</StatHint> : v)

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/endpoints" aria-label="All endpoints" className="text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <h1 className="text-2xl font-bold tracking-tight">{ep.name}</h1>
              <EndpointStatusBadge ep={ep} />
              {isSuperadmin && <HealthLine h={sum?.health} />}
            </div>
            {ep.description && <p className="pl-7 text-sm text-muted-foreground">{ep.description}</p>}
            {ep.status === "MAINTENANCE" && (
              <p role="status" className="pl-7 text-sm text-[#f9e2af]">
                In maintenance: new zPods, destroys, component, disk, global routing and enet changes on this endpoint are
                refused, for superadmins too, until maintenance is turned off. Runs already started keep going.
              </p>
            )}
          </div>
          {isSuperadmin && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditTarget(ep)}>
                <KeyRound className="h-3.5 w-3.5" />
                Verify &amp; update passwords
              </Button>
              <Button
                variant="outline"
                size="sm"
                className={cn("gap-1.5", ep.status === "MAINTENANCE" && "border-[#f9e2af]/40 text-[#f9e2af]")}
                onClick={() => setMaintenanceConfirm(true)}
              >
                <Wrench className="h-3.5 w-3.5" />
                {ep.status === "MAINTENANCE" ? "End maintenance" : "Maintenance"}
              </Button>
              <DeleteEndpointButton ep={ep} epZpods={epZpods} onDelete={setDeleteTarget} />
            </div>
          )}
        </div>

        <PageTabs tabs={tabs} value={tab} onChange={setTab} label="Endpoint" />

        {tab === "overview" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="pt-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-semibold">Compute</span>
                  <span className="rounded border border-[#89b4fa]/30 bg-[#89b4fa]/15 px-1.5 text-[11px] text-[#89b4fa]">{ep.endpoints.compute.driver}</span>
                </div>
                <ConfigRow label="Host" value={value(ep.endpoints.compute.hostname, sum?.health ? <HintCard title="vCenter" rows={[{ label: "version", value: sum.health.vcenter_version ?? "—" }, { label: "reachable", value: sum.health.vcenter_ok ? "yes" : "no", color: sum.health.vcenter_ok ? "#a6e3a1" : "#f38ba8" }]} /> : undefined)} />
                <ConfigRow label="Datacenter" value={ep.endpoints.compute.datacenter} />
                <ConfigRow label="Resource Pool" value={value(ep.endpoints.compute.resource_pool, sum ? <HintCard title="Cluster" rows={[{ label: "hosts", value: `${sum.hosts_connected} connected, ${sum.hosts_maintenance} in maintenance` }]} /> : undefined)} />
                <ConfigRow label="Datastore" value={value(ep.endpoints.compute.storage_datastore, sum?.ds_capacity_gb ? <HintCard title="Datastore" rows={[{ label: "capacity", value: formatGb(sum.ds_capacity_gb) }, { label: "used", value: `${sum.ds_used_pct}%` }]} /> : undefined)} />
                <ConfigRow label="VM Folder" value={ep.endpoints.compute.vmfolder} />
                {ep.endpoints.compute.vds && <ConfigRow label="VDS" value={ep.endpoints.compute.vds} />}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-semibold">Network</span>
                  <span className="rounded border border-[#89b4fa]/30 bg-[#89b4fa]/15 px-1.5 text-[11px] text-[#89b4fa]">{ep.endpoints.network.driver}</span>
                </div>
                <ConfigRow label="Host" value={value(ep.endpoints.network.hostname, sum?.health ? <HintCard title="NSX" rows={[{ label: "version", value: sum.health.nsx_version ?? "—" }, { label: "reachable", value: sum.health.nsx_ok == null ? "not checked" : sum.health.nsx_ok ? "yes" : (sum.health.nsx_error ?? "no"), color: sum.health.nsx_ok ? "#a6e3a1" : "#f38ba8" }]} /> : undefined)} />
                <ConfigRow
                  label="Networks"
                  value={value(ep.endpoints.network.networks, parseCidrCapacity(ep.endpoints.network.networks) ? <HintCard title="zPod network capacity" rows={[{ label: "one /24 per zPod; /24 in the pool", value: parseCidrCapacity(ep.endpoints.network.networks)! }, { label: "deployed", value: epZpods.length }]} /> : undefined)}
                />
                <ConfigRow label="Transport Zone" value={ep.endpoints.network.transportzone} />
                <ConfigRow label="Edge Cluster" value={ep.endpoints.network.edgecluster} />
                <ConfigRow label="T0" value={ep.endpoints.network.t0} />
              </CardContent>
            </Card>
          </div>
        )}
        {tab === "networks" && (
          <Card id="focus-networks" className={cn("transition-shadow", flash === "networks" && FLASH_CARD)}>
            <CardContent className="pt-6">
              <EndpointNetworks endpoint={ep} zpods={epZpods} />
            </CardContent>
          </Card>
        )}
        {tab === "usage" && isSuperadmin && <EndpointUsage endpointId={ep.id} />}
        {tab === "permissions" && isSuperadmin && (
          <Card>
            <CardContent className="pt-6">
              <EndpointPermissions
                endpoint={ep}
                permissions={permissions}
                allUsers={allUsers}
                allGroups={allGroups}
                onChanged={() => {
                  reload()
                  loadAccess()
                }}
              />
            </CardContent>
          </Card>
        )}
      </div>

      {editTarget && (
        <EndpointEditDialog
          endpoint={editTarget}
          open={!!editTarget}
          onOpenChange={(open) => {
            if (!open) setEditTarget(null)
          }}
          onSaveComplete={reload}
        />
      )}

      <ConfirmationDialog
        open={maintenanceConfirm}
        onOpenChange={setMaintenanceConfirm}
        title={ep.status === "MAINTENANCE" ? `End maintenance on ${ep.name}` : `Put ${ep.name} in maintenance`}
        description={
          ep.status === "MAINTENANCE"
            ? "New zPods, destroys, component, disk, global routing and enet changes on this endpoint are allowed again."
            : "New zPods, destroys, component, disk, global routing and enet changes on this endpoint are refused for everyone, superadmins included, until you end it. Runs already started finish; local networks, storage and NFS keep working."
        }
        onConfirm={handleMaintenance}
        loading={switching}
        confirmText={ep.status === "MAINTENANCE" ? "End maintenance" : "Start maintenance"}
        destructive={false}
        icon={<Wrench className="h-4 w-4" />}
      />

      <ConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title="Delete Endpoint"
        description={
          <>
            Are you sure you want to delete <strong>{deleteTarget?.name}</strong>? This action cannot be undone.
          </>
        }
        onConfirm={handleDelete}
        loading={deleting}
        confirmText="Delete"
        destructive
        icon={<Trash2 className="h-4 w-4" />}
      />
    </>
  )
}
