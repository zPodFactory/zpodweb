import { useCallback, useEffect, useMemo, useState } from "react"
import { EndpointLink, OwnerLinks, ProfileLink } from "@/components/entity-links"
import { Link, useNavigate, useParams } from "react-router"
import { useApi } from "@/hooks/use-api"
import { VlanBadge } from "@/components/vlan-badge"
import { CopyChip, ZpodComponentsTable } from "@/components/zpod-components-table"
import { usePolling } from "@/hooks/use-polling"
import { ZpodActivityCard } from "@/components/zpod-activity-card"
import { PageTabs } from "@/components/page-tabs"
import { ZpodGlance } from "@/components/zpod-glance"
import { FitToHeight } from "@/components/fit-to-height"
import { useTabParam } from "@/hooks/use-tab-param"
import { ZpodResourcesCard } from "@/components/zpod-resources-card"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import { Progress } from "@/components/ui/progress"
import { StatusBadge } from "@/components/status-badge"
import { toast } from "sonner"
import { IconTooltip } from "@/components/icon-tooltip"
import {
  ArrowLeft,
  Box,
  Layers,
  UserCog,
  Eye,
  EyeOff,
  Globe,
  Check,
  KeyRound,
  Loader2,
  Network,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users as UsersIcon,
  X,
  ChevronDown,
} from "lucide-react"
import type {
  Zpod,
  EndpointFull,
  ZpodNetwork,
  ZpodNetworkView,
  ZpodComponentView,
  ComponentFull,
  ProfileItemCreate,
  ZpodDnsEntry,
  Profile,
  ProfileItem,
  ZpodPermission,
  User,
  PermissionGroup,
} from "@/types"
import { ZpodPermission as ZpodPermissionEnum } from "@/types"
import { AddComponentDialog } from "@/components/add-component-dialog"
import { MaintenanceButton } from "@/components/endpoint-maintenance"
import { ElapsedTime } from "@/components/elapsed-time"
import { flattenProfileItems } from "@/lib/profile-utils"
import { zpodBuildPct, zpodSetupStatus } from "@/lib/zpod-utils"
import { ZpodSetupRow } from "@/components/build-progress-hover"
import { apiErrorDetail, cn, copyToClipboard, formatDateTime } from "@/lib/utils"
import { extractComponentType, extractComponentVersion, getComponentHex, componentStyles } from "@/lib/component-colors"
import { groupDeployedByUid } from "@/lib/build-progress"
import {
  cidrPrefix,
  cidrToGateway,
  cidrToVlanId,
  cidrToZcoreIp,
  cidrsOverlap,
  hasNetworksApi,
  managementNetwork,
  zcoreNetworkFeatures,
} from "@/lib/network-utils"
import { ZpodNetworksCard } from "@/components/zpod-networks-card"
import { ZpodStorageCard } from "@/components/zpod-storage-card"
import { useAuthStore } from "@/stores/auth-store"

// --- Detail row ---

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`text-sm text-right ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  )
}

// --- Header: copy the password from any tab, never shown ---

function CopyPasswordButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-1.5"
      onClick={async () => {
        if (await copyToClipboard(value)) {
          setCopied(true)
          toast.success("Password copied")
          setTimeout(() => setCopied(false), 2000)
        } else toast.error("Failed to copy password")
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-[#a6e3a1]" /> : <KeyRound className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy password"}
    </Button>
  )
}

// --- Password row with eye toggle + copy ---

function PasswordRow({ value }: { value: string | null }) {
  const [visible, setVisible] = useState(false)
  const display = value ?? "—"
  const masked = value ? "*".repeat(Math.min(value.length, 24)) : "—"

  return (
    <div className="flex justify-between items-center py-1">
      <span className="text-sm text-muted-foreground">Password</span>
      <div className="flex items-center gap-1">
        <span className="text-sm font-mono">{visible ? display : masked}</span>
        {value && (
          <>
            <IconTooltip label={visible ? "Hide password" : "Show password"}>
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              </Button>
            </IconTooltip>
            <IconTooltip label="Copy password">
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                onClick={async () => {
                  const ok = await copyToClipboard(value)
                  if (ok) toast.success("Password copied")
                  else toast.error("Failed to copy password")
                }}
              >
                <KeyRound className="h-3 w-3" />
              </Button>
            </IconTooltip>
          </>
        )}
      </div>
    </div>
  )
}

// --- Component type label ---

function componentTypeLabel(uid: string): string {
  return extractComponentType(uid)
}

// --- Network topology diagram (Visio-style) ---

function NetworkTopology({
  networks,
  views,
  t0Name,
  components,
  zpodName,
  endpointNetwork,
  zcoreOpen,
  onZcoreOpen,
}: {
  zcoreOpen: boolean
  onZcoreOpen: (open: boolean) => void
  networks: ZpodNetwork[]
  views: ZpodNetworkView[] | null
  t0Name: string
  components: ZpodComponentView[]
  zpodName: string
  endpointNetwork: EndpointFull["endpoints"]["network"] | null
}) {
  const firstNet = (views ? managementNetwork(views) : networks[0]) ?? null
  const prefix = firstNet ? cidrPrefix(firstNet.cidr) : "26"
  const restNets = networks.slice(1)
  const zcoreVlans = views ? views.filter((n) => !(n.kind === "zpod" && n.vlan_id === 0)).length : 0
  // T1 static routes to zcore: the routed /26s, plus the user networks advertised (or being advertised)
  const staticRoutes: { cidr: string; user?: ZpodNetworkView }[] = views
    ? [
        ...views.filter((n) => n.kind === "zpod" && n.vlan_id !== 0).map((n) => ({ cidr: n.cidr })),
        ...views
          .filter((n) => n.kind === "user" && (n.routing === "GLOBAL" || n.routing === "PENDING"))
          .map((n) => ({ cidr: n.cidr, user: n })),
      ]
    : restNets.map((n) => ({ cidr: n.cidr }))
  const zcoreIp = firstNet ? cidrToZcoreIp(firstNet.cidr) : "—"
  const t1InterfaceIp = firstNet
    ? `${cidrToGateway(firstNet.cidr)}/${prefix}`
    : "—"
  const t1Name = `zPod-${zpodName}-tier1`
  const segmentName = `zPod-${zpodName}-segment`
  const edgeCluster = endpointNetwork?.edgecluster ?? "—"
  const transportZone = endpointNetwork?.transportzone ?? "—"

  // Find zcore component for version display
  const zcoreComp = components.find((c) => extractComponentType(c.component.component_uid) === "zcore")
  const zcoreVersion = zcoreComp ? extractComponentVersion(zcoreComp.component.component_uid) : ""

  // Sort components by IP address (numerically), exclude zcore (shown separately)
  const sortedComponents = [...components]
    .filter((c) => !c.component.component_uid.toLowerCase().includes("zcore"))
    .sort((a, b) => {
      const ipToNum = (ip: string | null) => {
        if (!ip) return Number.MAX_SAFE_INTEGER
        const parts = ip.split(".").map(Number)
        return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
      }
      return ipToNum(a.ip) - ipToNum(b.ip)
    })

  // The zPod network a component's IP is on, the most specific one: its VLAN is what the
  // component is plugged into (a VLAN portgroup, or its own tag with --vlan-id)
  const allNets: ZpodNetwork[] = views ?? networks
  const networkOf = (ip: string | null) =>
    ip
      ? allNets
          .filter((n) => cidrsOverlap(`${ip}/32`, n.cidr))
          .sort((a, b) => Number(cidrPrefix(b.cidr)) - Number(cidrPrefix(a.cidr)))[0]
      : undefined

  return (
    <div className="pb-6 px-2 overflow-x-auto">
      <div className="flex flex-col items-center min-w-fit">
        {/* Upper diagram: boxes with side-text, left-aligned as a group */}
        <div className="flex flex-col items-start">
          {/* ── NSX T0 Router ── */}
          <div className="flex items-start gap-4">
            <div className="rounded-lg border-2 border-blue-500/50 bg-blue-500/10 px-6 py-3 text-center shadow-md shadow-blue-500/5 min-w-[180px]">
              <div className="text-xs uppercase tracking-widest text-blue-400/70 font-medium">
                NSX T0
              </div>
              <div className="text-sm font-bold text-blue-300">{t0Name || "T0"}</div>
            </div>
            <div className="text-xs text-muted-foreground space-y-0.5 pt-1">
              {endpointNetwork && (
                <>
                  <div>
                    zPodFactory Endpoint:{" "}
                    <span className="font-mono text-foreground/80">{endpointNetwork.hostname}</span>
                    <span className="ml-1">({endpointNetwork.driver.toLowerCase()})</span>
                  </div>
                  <div>
                    zPodFactory Networks:{" "}
                    <span className="font-mono text-foreground/80">{endpointNetwork.networks}</span>
                  </div>
                  <div>
                    Edge Cluster:{" "}
                    <span className="font-mono text-foreground/80">{edgeCluster}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Vertical connector T0 → T1 with CGNAT label */}
          <div className="flex items-stretch gap-4 ml-[89px]">
            <div className="w-px bg-gradient-to-b from-blue-500/40 to-purple-500/40 min-h-[48px]" />
            <div className="text-xs text-muted-foreground/70 italic py-3">
              NSX T0/T1 Auto-plumbing (100.64.0.0/10 CGNAT)
            </div>
          </div>

          {/* ── NSX T1 Router ── */}
          <div className="flex items-center gap-4">
            <div className="rounded-lg border-2 border-purple-500/50 bg-purple-500/10 px-6 py-3 text-center shadow-md shadow-purple-500/5 min-w-[180px]">
              <div className="text-xs uppercase tracking-widest text-purple-400/70 font-medium">
                NSX T1
              </div>
              <div className="text-sm font-bold text-purple-300">{t1Name}</div>
            </div>
            <div className="text-xs text-muted-foreground">
              Edge Cluster:{" "}
              <span className="font-mono text-foreground/80">{edgeCluster}</span>
            </div>
          </div>

          {/* Vertical connector T1 → Segment with interface + static routes */}
          <div className="flex items-stretch gap-4 ml-[89px]">
            <div className="w-0.5 bg-purple-500/30 min-h-[20px]" />
            <div className="text-xs font-mono text-foreground/80 py-1">
              {t1InterfaceIp}{" "}
              <span className="text-muted-foreground font-sans">(zPod Management Network)</span>
            </div>
          </div>
          {staticRoutes.length > 0 && (
            <>
              <div className="flex items-stretch gap-4 ml-[89px]">
                <div className="w-0.5 bg-purple-500/25 min-h-[12px]" />
                <div className="text-xs text-muted-foreground py-0.5" />
              </div>
              <div className="flex items-stretch gap-4 ml-[89px]">
                <div className="w-0.5 bg-purple-500/20 min-h-[20px]" />
                <div className="text-xs text-muted-foreground space-y-0.5 py-1">
                  <div className="font-medium">NSX-T1 Static routes to <span className="text-amber-400/80">zcore</span> (eth0):</div>
                  {staticRoutes.map(({ cidr, user }) =>
                    user ? (
                      <div
                        key={cidr}
                        className={cn(
                          "font-mono ml-2 flex items-center gap-1",
                          user.routing === "GLOBAL" ? "text-[#fab387]" : "text-[#f9e2af]"
                        )}
                      >
                        {user.routing === "PENDING" && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{cidr}</span>
                        {user.routing === "GLOBAL" && <span>{" → "}{zcoreIp}</span>}
                        <span className="font-sans">
                          {" "}({user.name}, {user.routing === "GLOBAL" ? "user" : "routing change running"})
                        </span>
                      </div>
                    ) : (
                      <div key={cidr} className="font-mono ml-2">
                        <span className="text-foreground/80">{cidr}</span>
                        {" → "}
                        <span className="text-foreground/80">{zcoreIp}</span>
                        <span className="font-sans text-amber-400/80"> (zcore)</span>
                      </div>
                    )
                  )}
                </div>
              </div>
            </>
          )}
          {/* Segment info — connector continues to trunk line */}
          <div className="flex items-stretch gap-4 ml-[89px]">
            <div className="w-0.5 bg-gradient-to-b from-purple-500/20 to-zinc-500/40 min-h-[40px]" />
            <div className="text-xs text-muted-foreground space-y-0.5 py-2">
              <div>
                <span className="font-mono text-foreground/80">{segmentName}</span>
                <span className="ml-1">({transportZone})</span>
              </div>
              <div className="italic">This NSX Segment carries VLANs [0-4094] (802.1Q Trunk)</div>
            </div>
          </div>

          {/* Final connector reaching the trunk line */}
          <div className="flex items-stretch ml-[89px]">
            <div className="w-0.5 bg-zinc-500/40 min-h-[12px]" />
          </div>
        </div>
        {/* px-20: the fade at both ends falls on the trunk line past the outer boxes, never on a box */}
        <div className="relative w-full mt-0 overflow-hidden px-20" style={{ WebkitMaskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)', maskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)' }}>
          <div className="flex justify-center gap-5 mt-0 flex-wrap">
            {/* zCore card with interface details — always first */}
            <div className="flex flex-col items-center relative">
              <div className="absolute top-0 h-0.5 pointer-events-none" style={{ left: '-50vw', right: '-50vw', background: 'rgb(113 113 122 / 0.35)' }} />
              <div className="w-px h-5 bg-amber-500/40" />
              <div className="relative rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-center min-w-[110px] shadow-sm whitespace-nowrap">
                {/* top right: the same spot opens and closes, no mouse travel */}
                {zcoreVlans > 0 && (
                  <button
                    type="button"
                    onClick={() => onZcoreOpen(!zcoreOpen)}
                    aria-label={zcoreOpen ? "Hide the VLAN interfaces" : `Show ${zcoreVlans} VLAN interface${zcoreVlans === 1 ? "" : "s"}`}
                    data-hint={zcoreOpen ? "Hide the VLAN interfaces" : `${zcoreVlans} VLAN interface${zcoreVlans === 1 ? "" : "s"}`}
                    className="absolute right-1.5 top-1.5 rounded text-amber-400/70 hover:text-amber-300"
                  >
                    <ChevronDown className={cn("h-4 w-4 transition-transform", zcoreOpen && "rotate-180")} />
                  </button>
                )}
                <div className="text-xs uppercase tracking-wider text-amber-400/70 font-medium">
                  zCore
                  {zcoreVersion && <span className="ml-1 normal-case">{zcoreVersion}</span>}
                </div>
                <div className="text-xs font-semibold text-amber-300 mt-0.5">{zcoreComp?.hostname ?? "zcore"}</div>
                <div className="text-xs text-muted-foreground font-mono mt-0.5">
                  {zcoreIp}
                </div>
                {/* Interface details */}
                {views ? (
                  <ZcoreInterfaces views={views} zcoreIp={zcoreIp} all={zcoreOpen} />
                ) : (
                <div className="mt-1.5 pt-1.5 border-t border-amber-500/20 space-y-0.5 text-left">
                    {firstNet && (
                      <div className="text-xs font-mono whitespace-nowrap">
                        <span className="text-amber-300">eth0</span>
                        <span className="text-muted-foreground ml-1">
                          {cidrToZcoreIp(firstNet.cidr)}/{prefix}
                        </span>
                        <span className="text-muted-foreground/60 font-sans ml-1">(Untagged)</span>
                      </div>
                    )}
                    {restNets.map((net) => {
                      const vlan = cidrToVlanId(net.cidr)
                      return (
                        <div key={net.id} className="text-xs font-mono whitespace-nowrap">
                          <span className="text-amber-300">eth1.{vlan}</span>
                          <span className="text-muted-foreground ml-1">
                            {cidrToGateway(net.cidr)}/{prefix}
                          </span>
                          <span className="text-muted-foreground/60 font-sans ml-1">(VLAN {vlan})</span>
                        </div>
                      )
                    })}
                </div>
                )}
              </div>
            </div>

            {/* Other components sorted by IP */}
            {sortedComponents.map((comp) => {
              const hex = getComponentHex(comp.component.component_uid)
              const s = componentStyles(hex)
              const typeLabel = componentTypeLabel(comp.component.component_uid)
              const version = extractComponentVersion(comp.component.component_uid)
              return (
                <div key={`${comp.component.id}-${comp.hostname}`} className="flex flex-col items-center relative">
                  <div className="absolute top-0 h-0.5 pointer-events-none" style={{ left: '-50vw', right: '-50vw', background: 'rgb(113 113 122 / 0.35)' }} />
                  <div className="w-px h-5" style={s.line} />
                  <div
                    className="rounded-lg border px-3 py-2 text-center min-w-[110px] shadow-sm whitespace-nowrap"
                    style={{ ...s.border, ...s.bg }}
                  >
                    <div
                      className="text-xs uppercase tracking-wider font-medium"
                      style={s.textMuted}
                    >
                      {typeLabel}
                      {version && <span className="ml-1 normal-case">{version}</span>}
                    </div>
                    <div className="text-xs font-semibold mt-0.5" style={s.text}>
                      {comp.hostname ?? "—"}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono mt-0.5">
                      {comp.ip ?? "no ip"}
                    </div>
                    {(() => {
                      // Untagged (the management network) is the default: only a VLAN is called out
                      const net = networkOf(comp.ip)
                      const vlan = net ? (net.vlan_id ?? cidrToVlanId(net.cidr)) : 0
                      if (!net || !vlan) return null
                      return (
                        <VlanBadge vlan={vlan} hint={`On zPod network ${net.name ?? net.cidr} (${net.cidr})`}>
                          {net.kind === "user" && net.name && <span className="text-[#89b4fa]/70">· {net.name}</span>}
                        </VlanBadge>
                      )
                    })()}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

const IF_STATUS_DOT: Record<string, string> = {
  ACTIVE: "bg-[#a6e3a1]",
  DISABLED: "bg-[#f2805e]",
  MISSING: "bg-[#f38ba8]",
  UNKNOWN: "bg-[#7f849c]",
}

/** Every interface of zcore, grouped like the Networks table, with its live status. */
/** eth0 only by default: the VLAN interfaces unfold on demand, the diagram stays short */
function ZcoreInterfaces({ views, zcoreIp, all }: { views: ZpodNetworkView[]; zcoreIp: string; all: boolean }) {
  const groups: { kind: ZpodNetworkView["kind"]; label: string }[] = [
    { kind: "zpod", label: "zPod" },
    { kind: "zcore", label: "zcore" },
    { kind: "user", label: "user" },
  ]
  return (
    <div className="mt-1.5 pt-1.5 border-t border-amber-500/20 grid grid-cols-[auto_max-content_max-content_max-content] items-center gap-x-3 text-left text-xs font-mono">
      {groups.map((g) => {
        const rows = views.filter((n) => n.kind === g.kind)
        if (!rows.length) return null
        // folded rows stay in the grid at zero height: the box keeps its unfolded width, so the
        // chevron in its corner does not move when it opens
        const fold = (shown: boolean) => (shown ? "py-px" : "invisible h-0 overflow-hidden")
        return [
          <div key={`h-${g.kind}`} className={cn("col-span-4 font-sans text-[10px] uppercase tracking-wider text-muted-foreground/70", all ? "pt-1" : "invisible h-0 overflow-hidden")}>
            {g.label}
          </div>,
          ...rows.map((n) => {
            const f = fold(all || (n.kind === "zpod" && n.vlan_id === 0))
            const label =
              n.vlan_id === 0
                ? { text: "Untagged", cls: "text-muted-foreground/60" }
                : n.kind !== "user"
                  ? { text: `VLAN ${n.vlan_id}`, cls: "text-muted-foreground/60" }
                  : n.status !== "ACTIVE"
                    ? { text: `VLAN ${n.vlan_id} · down`, cls: "text-[#f2805e]" }
                    : n.routing === "GLOBAL"
                      ? { text: `VLAN ${n.vlan_id} · global`, cls: "text-[#fab387]" }
                      : n.routing === "PENDING"
                        ? { text: `VLAN ${n.vlan_id} · pending`, cls: "text-[#f9e2af]" }
                        : n.masquerade
                          ? { text: `VLAN ${n.vlan_id} · masquerade`, cls: "text-[#a6e3a1]" }
                          : { text: `VLAN ${n.vlan_id}`, cls: "text-muted-foreground/60" }
            return [
              <span key={`d-${n.name}`} className={cn("w-1.5 rounded-full", f === "py-px" ? "h-1.5" : "invisible h-0", IF_STATUS_DOT[n.status] ?? IF_STATUS_DOT.UNKNOWN)} data-hint={n.status} />,
              <span key={`i-${n.name}`} className={cn("whitespace-nowrap text-amber-300", f)}>{n.vlan_id === 0 ? "eth0" : `eth1.${n.vlan_id}`}</span>,
              <span key={`g-${n.name}`} className={cn("whitespace-nowrap text-muted-foreground", f)}>
                {n.vlan_id === 0 ? `${zcoreIp}/${n.cidr.split("/")[1]}` : n.gateway}
              </span>,
              <span key={`l-${n.name}`} className={cn("whitespace-nowrap font-sans", label.cls, f)}>{label.text}</span>,
            ]
          }),
        ]
      })}
    </div>
  )
}

// --- Main page ---

const ZPOD_TABS = [
  { key: "overview", label: "Overview" },
  { key: "topology", label: "Topology" },
  { key: "components", label: "Components" },
  { key: "networks", label: "Networks & DNS" },
  { key: "storage", label: "Storage & NFS" },
  { key: "usage", label: "Usage" },
  { key: "activity", label: "Activity" },
] as const

/** A tab label with a count beside it */
function Counted({ label, n }: { label: string; n: number }) {
  return (
    <>
      {label}
      {n > 0 && <span className="ml-1.5 rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{n}</span>}
    </>
  )
}

export function ZpodDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [tab, setTab] = useTabParam(ZPOD_TABS)
  const [zcoreOpen, setZcoreOpen] = useState(false)
  const navigate = useNavigate()
  const {
    fetchZpod,
    deleteZpod,
    fetchEndpoints,
    fetchComponents,
    fetchProfiles,
    addZpodComponent,
    deleteZpodComponent,
    fetchZpodDns,
    createZpodDns,
    deleteZpodDns,
    fetchUsers,
    fetchPermissionGroups,
    fetchZpodMyPermission,
    fetchZpodNetworks,
    addZpodPermissionUser,
    removeZpodPermissionUser,
    addZpodPermissionGroup,
    removeZpodPermissionGroup,
  } = useApi()

  const isSuperadmin = useAuthStore((s) => s.user?.superadmin ?? false)
  const [zpod, setZpod] = useState<Zpod | null>(null)
  const [myPermission, setMyPermission] = useState<ZpodPermission | null>(null)
  const [endpoints, setEndpoints] = useState<EndpointFull[]>([])
  const [allComponents, setAllComponents] = useState<ComponentFull[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [showDestroy, setShowDestroy] = useState(false)
  const [destroying, setDestroying] = useState(false)
  const [showAddComponent, setShowAddComponent] = useState(false)
  const [addingComponent, setAddingComponent] = useState(false)
  const [deleteCompTarget, setDeleteCompTarget] = useState<ZpodComponentView | null>(null)
  const [deletingComponent, setDeletingComponent] = useState(false)

  // DNS state
  const [dnsEntries, setDnsEntries] = useState<ZpodDnsEntry[]>([])

  // Networks: GET /zpods/{id}/networks (live status from zboxapi), polled with the zPod
  const [liveNetworks, setLiveNetworks] = useState<ZpodNetworkView[] | null>(null)
  const [liveNetworksFailed, setLiveNetworksFailed] = useState(false)
  const [showAddDns, setShowAddDns] = useState(false)
  const [dnsHostname, setDnsHostname] = useState("")
  const [dnsIp, setDnsIp] = useState("")
  const [addingDns, setAddingDns] = useState(false)
  const [deleteDnsTarget, setDeleteDnsTarget] = useState<ZpodDnsEntry | null>(null)
  const [deletingDns, setDeletingDns] = useState(false)

  // Permissions state
  const [allUsers, setAllUsers] = useState<User[]>([])
  const [allGroups, setAllGroups] = useState<PermissionGroup[]>([])
  const [permAddTarget, setPermAddTarget] = useState<{
    permission: ZpodPermission
    kind: "user" | "group"
  } | null>(null)
  const [permAddSelection, setPermAddSelection] = useState<string>("")
  const [permMutating, setPermMutating] = useState(false)
  const [permRemoveTarget, setPermRemoveTarget] = useState<{
    permission: ZpodPermission
    kind: "user" | "group"
    id: number
    name: string
  } | null>(null)

  const zpodId = Number(id)

  // Check if zcore component is ACTIVE (DNS server must be up before querying DNS)
  const zcoreActive = zpod?.components?.some(
    (c) => extractComponentType(c.component.component_uid) === "zcore" && c.status === "ACTIVE"
  ) ?? false

  // Only on a zpodapi with user networks (its zPod view carries the network kinds)
  const loadNetworks = useCallback(
    (z: Zpod) => {
      if (!hasNetworksApi(z.networks)) return
      fetchZpodNetworks(z.id)
        .then((rows) => {
          setLiveNetworks(rows)
          setLiveNetworksFailed(false)
        })
        .catch(() => setLiveNetworksFailed(true))
    },
    [fetchZpodNetworks]
  )

  const loadZpod = useCallback(() => {
    fetchZpod(zpodId).then((z) => {
      setZpod(z)
      loadNetworks(z)
      // Only fetch DNS when zcore is ACTIVE
      const hasActiveZcore = z.components?.some(
        (c) => extractComponentType(c.component.component_uid) === "zcore" && c.status === "ACTIVE"
      )
      if (hasActiveZcore) {
        fetchZpodDns(zpodId).then(setDnsEntries).catch(() => {})
      }
    }).catch(() => {})
  }, [fetchZpod, fetchZpodDns, zpodId, loadNetworks])

  useEffect(() => {
    // Fetch myPermission alongside the rest so action buttons don't briefly
    // flash as read-only on first paint.
    Promise.all([
      fetchZpod(zpodId),
      fetchEndpoints(),
      fetchComponents(),
      fetchProfiles(),
      fetchZpodMyPermission(zpodId).catch(() => null),
    ])
      .then(async ([z, eps, comps, profs, mine]) => {
        setZpod(z)
        loadNetworks(z)
        setEndpoints(eps)
        setAllComponents(comps)
        setProfiles(profs)
        setMyPermission(mine?.permission ?? null)
        // Only fetch DNS when zcore is ACTIVE
        const hasActiveZcore = z.components?.some(
          (c) => extractComponentType(c.component.component_uid) === "zcore" && c.status === "ACTIVE"
        )
        if (hasActiveZcore) {
          try {
            const dns = await fetchZpodDns(zpodId)
            setDnsEntries(dns)
          } catch { /* ignore */ }
        }
      })
      .catch(() => toast.error("Failed to fetch zpod"))
      .finally(() => setLoading(false))
  }, [fetchZpod, fetchEndpoints, fetchComponents, fetchProfiles, fetchZpodDns, fetchZpodMyPermission, loadNetworks, zpodId])

  // Fetch users & permission groups (used by permission editors). Tolerate
  // failures: a non-superadmin may lack access to one or both endpoints.
  useEffect(() => {
    fetchUsers().then(setAllUsers).catch(() => setAllUsers([]))
    fetchPermissionGroups().then(setAllGroups).catch(() => setAllGroups([]))
  }, [fetchUsers, fetchPermissionGroups])

  usePolling(loadZpod)

  const handleDestroy = async () => {
    if (!zpod) return
    setDestroying(true)
    try {
      await deleteZpod(zpod.id)
      toast.success(`Destroying zpod "${zpod.name}"`)
      navigate("/zpods")
    } catch (err) {
      toast.error(`Failed to destroy zpod "${zpod.name}"`, { description: apiErrorDetail(err) })
    } finally {
      setDestroying(false)
      setShowDestroy(false)
    }
  }

  const handleAddComponent = async (payload: ProfileItemCreate) => {
    if (!zpod) return
    setAddingComponent(true)
    try {
      await addZpodComponent(zpod.id, payload)
      toast.success(`Component "${payload.component_uid}" added`)
      setShowAddComponent(false)
      loadZpod()
    } catch (err) {
      toast.error(`Failed to add component "${payload.component_uid}"`, { description: apiErrorDetail(err) })
    } finally {
      setAddingComponent(false)
    }
  }

  const handleDeleteComponent = async () => {
    if (!zpod || !deleteCompTarget) return
    setDeletingComponent(true)
    try {
      const identifier = deleteCompTarget.hostname
        ? `hostname=${deleteCompTarget.hostname}`
        : String(deleteCompTarget.component.id)
      await deleteZpodComponent(zpod.id, identifier)
      toast.success(`Component "${deleteCompTarget.hostname ?? deleteCompTarget.component.component_uid}" removed`)
      setDeleteCompTarget(null)
      loadZpod()
    } catch (err) {
      toast.error(`Failed to remove component "${deleteCompTarget.hostname ?? deleteCompTarget.component.component_uid}"`, {
        description: apiErrorDetail(err),
      })
    } finally {
      setDeletingComponent(false)
    }
  }

  const handleAddDns = async () => {
    if (!zpod || !dnsHostname.trim()) return
    setAddingDns(true)
    try {
      const payload: { hostname: string; ip?: string } = {
        hostname: dnsHostname.trim(),
      }
      if (dnsIp.trim()) payload.ip = dnsIp.trim()
      await createZpodDns(zpod.id, payload)
      toast.success(`DNS entry "${dnsHostname.trim()}" added`)
      setShowAddDns(false)
      setDnsHostname("")
      setDnsIp("")
      loadZpod()
    } catch {
      toast.error(`Failed to add DNS entry "${dnsHostname.trim()}"`)
    } finally {
      setAddingDns(false)
    }
  }

  const handleDeleteDns = async () => {
    if (!zpod || !deleteDnsTarget) return
    setDeletingDns(true)
    try {
      await deleteZpodDns(zpod.id, deleteDnsTarget.ip, deleteDnsTarget.hostname)
      toast.success(`DNS entry "${deleteDnsTarget.hostname}" removed`)
      setDeleteDnsTarget(null)
      loadZpod()
    } catch {
      toast.error(`Failed to remove DNS entry "${deleteDnsTarget.hostname}"`)
    } finally {
      setDeletingDns(false)
    }
  }

  const closePermAddDialog = () => {
    setPermAddTarget(null)
    setPermAddSelection("")
  }

  const handlePermAdd = async () => {
    if (!zpod || !permAddTarget || !permAddSelection) return
    const targetId = Number(permAddSelection)
    if (!Number.isFinite(targetId)) return
    setPermMutating(true)
    try {
      if (permAddTarget.kind === "user") {
        await addZpodPermissionUser(zpod.id, permAddTarget.permission, { user_id: targetId })
        const name = allUsers.find((u) => u.id === targetId)?.username ?? `#${targetId}`
        toast.success(`User "${name}" granted ${permAddTarget.permission}`)
      } else {
        await addZpodPermissionGroup(zpod.id, permAddTarget.permission, { group_id: targetId })
        const name = allGroups.find((g) => g.id === targetId)?.name ?? `#${targetId}`
        toast.success(`Group "${name}" granted ${permAddTarget.permission}`)
      }
      closePermAddDialog()
      loadZpod()
    } catch {
      toast.error(`Failed to add ${permAddTarget.kind}`)
    } finally {
      setPermMutating(false)
    }
  }

  const handlePermRemove = async () => {
    if (!zpod || !permRemoveTarget) return
    setPermMutating(true)
    try {
      if (permRemoveTarget.kind === "user") {
        await removeZpodPermissionUser(zpod.id, permRemoveTarget.permission, {
          user_id: permRemoveTarget.id,
        })
      } else {
        await removeZpodPermissionGroup(zpod.id, permRemoveTarget.permission, {
          group_id: permRemoveTarget.id,
        })
      }
      toast.success(
        `${permRemoveTarget.kind === "user" ? "User" : "Group"} "${permRemoveTarget.name}" removed from ${permRemoveTarget.permission}`
      )
      setPermRemoveTarget(null)
      loadZpod()
    } catch {
      toast.error(`Failed to remove ${permRemoveTarget.kind}`)
    } finally {
      setPermMutating(false)
    }
  }

  // Hostnames that belong to zcore (protected from deletion)
  const zcoreHostnames = new Set<string>()
  if (zpod) {
    const zcoreComp = zpod.components?.find((c) => extractComponentType(c.component.component_uid) === "zcore")
    if (zcoreComp?.hostname) {
      zcoreHostnames.add(zcoreComp.hostname)
      zcoreHostnames.add(`${zcoreComp.hostname}.${zpod.domain}`)
    }
    zcoreHostnames.add("zcore")
    zcoreHostnames.add(`zcore.${zpod.domain}`)
    zcoreHostnames.add("localhost")
  }

  // Build progress hover card data (must be before early returns for hook rules)
  const zpodProfile = zpod ? profiles.find((p) => p.name === zpod.profile) : undefined
  const profileSteps = useMemo(() => zpodProfile?.profile ?? [], [zpodProfile])
  const totalFromProfile = zpodProfile ? flattenProfileItems(zpodProfile.profile).length : 0
  const showBuildProgress = zpod != null &&
    zpod.status !== "ACTIVE" &&
    zpod.status !== "DELETED" &&
    zpod.status !== "DELETING" &&
    !zpod.status.endsWith("_FAILED") &&
    totalFromProfile > 0
  const buildPct = zpod ? zpodBuildPct(zpod, totalFromProfile) : 0

  const buildHoverRows = useMemo(() => {
    if (!showBuildProgress || !zpod) return null
    const deployedByUid = groupDeployedByUid(zpod.components ?? [])
    type HoverRow = {
      pi: ProfileItem; key: string
      firstInTrunk: boolean; lastInTrunk: boolean
      parallel: boolean; firstInGroup: boolean; lastInGroup: boolean
    }
    const rows: HoverRow[] = []
    const total = profileSteps.reduce((n, s) => n + (Array.isArray(s) ? s.length : 1), 0)
    let idx = 0
    profileSteps.forEach((step, si) => {
      const items = Array.isArray(step) ? step : [step]
      const isParallel = items.length > 1
      items.forEach((pi, ii) => {
        rows.push({
          pi, key: `${si}-${ii}`,
          firstInTrunk: idx === 0, lastInTrunk: idx === total - 1,
          parallel: isParallel, firstInGroup: ii === 0, lastInGroup: ii === items.length - 1,
        })
        idx++
      })
    })
    return { rows, deployedByUid }
  }, [showBuildProgress, zpod, profileSteps])

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  if (!zpod) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => navigate("/zpods")}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to zPods
        </Button>
        <Card>
          <CardContent className="py-8">
            <p className="text-center text-sm text-muted-foreground">
              zPod not found
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Resolve endpoint details
  const endpointFull = endpoints.find((ep) => ep.id === zpod.endpoint?.id)
  // zpodapi refuses destroy, component, disk and global routing changes on it (503)
  const inMaintenance = zpod.endpoint?.status === "MAINTENANCE"
  const zcoreComp = zpod.components?.find(
    (c) => extractComponentType(c.component.component_uid) === "zcore"
  )
  const zcoreVersion = zcoreComp ? extractComponentVersion(zcoreComp.component.component_uid) : ""
  const networkFeatures = zcoreNetworkFeatures(zcoreVersion)
  const mgmtNetwork = managementNetwork(zpod.networks ?? [])

  // Is the current user a maintainer? Driven by GET /zpods/{id}/permissions/mine
  // (superadmins get a virtual ADMIN server-side, so no client-side special case).
  const isMaintainer =
    myPermission === ZpodPermissionEnum.OWNER ||
    myPermission === ZpodPermissionEnum.ADMIN

  // Per-permission lookup (kept in fixed order)
  const permissionLevels: ZpodPermission[] = [
    ZpodPermissionEnum.OWNER,
    ZpodPermissionEnum.ADMIN,
    ZpodPermissionEnum.USER,
  ]
  const permissionsByLevel = new Map<ZpodPermission, { users: User[]; groups: PermissionGroup[] }>()
  for (const level of permissionLevels) {
    const entry = zpod.permissions?.find((p) => p.permission === level)
    permissionsByLevel.set(level, {
      users: entry?.users ?? [],
      groups: entry?.permission_groups ?? [],
    })
  }

  // For the add dialog: candidates not already assigned at the target level
  const addCandidates = (() => {
    if (!permAddTarget) return [] as { id: number; label: string }[]
    const current = permissionsByLevel.get(permAddTarget.permission)
    if (permAddTarget.kind === "user") {
      const taken = new Set(current?.users.map((u) => u.id))
      return allUsers
        .filter((u) => !taken.has(u.id))
        .map((u) => ({ id: u.id, label: u.username }))
    }
    const taken = new Set(current?.groups.map((g) => g.id))
    return allGroups
      .filter((g) => !taken.has(g.id))
      .map((g) => ({ id: g.id, label: g.name }))
  })()

  // Features
  const featureStr =
    zpod.features && Object.keys(zpod.features).length > 0
      ? Object.entries(zpod.features)
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ")
      : "None"

  // T0 name from endpoint
  const t0Name = endpointFull?.endpoints.network.t0 ?? ""

  const statusBadgeElement = showBuildProgress ? (
    <HoverCard>
      <HoverCardTrigger asChild>
        <span className="cursor-default">
          <StatusBadge status={zpod.status} />
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="min-w-[280px] px-4 py-3 bg-[#11111b] border-[#45475a]" side="bottom">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-zinc-100">Build Progress</p>
          <span className="text-xs text-zinc-400 tabular-nums">(<ElapsedTime date={zpod.creation_date} />)</span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <Progress value={buildPct} className="h-2 flex-1" />
          <span className="text-xs font-medium text-zinc-300 tabular-nums">{buildPct}%</span>
        </div>
        {buildHoverRows && "rows" in buildHoverRows && (
          <div className="mt-2.5">
            <ZpodSetupRow status={zpodSetupStatus(zpod)} />
            {buildHoverRows.rows.map((row) => {
              const candidates = buildHoverRows.deployedByUid.get(row.pi.component_uid) ?? []
              const deployed = (row.pi.hostname
                ? candidates.find((c) => c.hostname === row.pi.hostname)
                : candidates[0]) ?? null
              const name = deployed
                ? (deployed.hostname ?? deployed.component.component_name)
                : (row.pi.hostname ?? extractComponentType(row.pi.component_uid))
              const status = deployed ? deployed.status : "TBD"
              const textColor = deployed ? "text-zinc-300" : "text-zinc-500"
              return (
                <div key={row.key} className="flex items-center min-h-[28px] text-sm">
                  <div className="flex flex-col items-center w-0.5 shrink-0 self-stretch">
                    <div className="flex-1 w-full bg-zinc-600/60" />
                    <span className="h-[5px] w-[5px] rounded-full bg-zinc-400 shrink-0" />
                    <div className={`flex-1 w-full${row.lastInTrunk ? "" : " bg-zinc-600/60"}`} />
                  </div>
                  {row.parallel ? (
                    <>
                      {row.firstInGroup ? (
                        <span className="w-2.5 border-t-2 border-[#f5c2e7]/70 shrink-0" />
                      ) : (
                        <span className="w-2.5 shrink-0" />
                      )}
                      <div className="flex flex-col items-center w-0.5 shrink-0 self-stretch">
                        <div className={`flex-1 w-full${row.firstInGroup ? "" : " bg-[#f5c2e7]/70"}`} />
                        <span className="h-[5px] w-[5px] rounded-full bg-[#f5c2e7] shrink-0" />
                        <div className={`flex-1 w-full${row.lastInGroup ? "" : " bg-[#f5c2e7]/70"}`} />
                      </div>
                      <span className="w-2.5 border-t-2 border-[#f5c2e7]/70 shrink-0" />
                    </>
                  ) : (
                    <span className="w-3.5 border-t border-zinc-500/70 shrink-0" />
                  )}
                  <span className={`${textColor} ml-1.5 truncate text-left`}>{name}</span>
                  <span className="ml-auto pl-3 shrink-0"><StatusBadge status={status} /></span>
                </div>
              )
            })}
          </div>
        )}
      </HoverCardContent>
    </HoverCard>
  ) : (
    <StatusBadge status={zpod.status} />
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/zpods")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight">
                {zpod.name}
                <span className="text-muted-foreground font-normal ml-2 text-lg">({zpod.domain})</span>
              </h1>
              {statusBadgeElement}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground [&_a]:text-[#89b4fa] [&_a:hover]:underline [&_a]:underline-offset-2">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" aria-label="Profile" />
                <ProfileLink name={zpod.profile} />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Box className="h-3.5 w-3.5" aria-label="Endpoint" />
                <EndpointLink endpoint={zpod.endpoint} />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UserCog className="h-3.5 w-3.5" aria-label="Owner" />
                <OwnerLinks zpod={zpod} />
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {zpod.password && <CopyPasswordButton value={zpod.password} />}
          {isMaintainer &&
            (inMaintenance ? (
              <MaintenanceButton endpoints={zpod.endpoint ? [zpod.endpoint] : []} label="Destroy" />
            ) : (
              <Button variant="destructive" size="sm" onClick={() => setShowDestroy(true)}>
                <Trash2 className="mr-1 h-3 w-3" />
                Destroy
              </Button>
            ))}
        </div>
      </div>

      {inMaintenance && (
        <div role="status" className="rounded-md border border-[#f9e2af]/40 bg-[#f9e2af]/10 px-3 py-2 text-sm text-[#f9e2af]">
          Endpoint {zpod.endpoint?.name} is in maintenance: destroy, component, disk and global routing changes are
          refused until an administrator ends the maintenance on the{" "}
          <Link to={`/endpoints/${zpod.endpoint?.id}`} className="underline underline-offset-2">endpoint's page</Link>. Local networks,
          storage and NFS keep working.
        </div>
      )}

      <PageTabs
        tabs={ZPOD_TABS.map((t) =>
          t.key === "components"
            ? { key: t.key, label: <Counted label={t.label} n={zpod.components?.length ?? 0} /> }
            : t.key === "networks"
              ? { key: t.key, label: <Counted label={t.label} n={zpod.networks?.length ?? 0} /> }
              : t
        )}
        value={tab}
        onChange={setTab}
        label="zPod"
      />

      {/* Destroy dialog */}
      <Dialog open={showDestroy} onOpenChange={setShowDestroy}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Destroy zPod</DialogTitle>
            <DialogDescription>
              Are you sure you want to destroy{" "}
              <span className="font-semibold">{zpod.name}</span>? This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowDestroy(false)}
              disabled={destroying}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDestroy}
              disabled={destroying}
            >
              {destroying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Destroy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {tab === "topology" && (
        zpod.networks?.length > 0 ? (
            <Card className="relative">
              {/* the title sits beside the T0 box, not above the diagram: more height for it */}
              <CardTitle className="absolute left-6 top-6 z-10 flex items-center gap-2 text-base">
                <Network className="h-4 w-4" />
                Topology
              </CardTitle>
              <CardContent className="pt-6">
                {/* scaled down to fit the window's height: the whole zPod in one screen */}
                {/* hold: unfolding zcore's interfaces grows the diagram downward, it is not rescaled */}
                <FitToHeight hold={zcoreOpen}>
                <NetworkTopology
                  zcoreOpen={zcoreOpen}
                  onZcoreOpen={setZcoreOpen}
                  networks={zpod.networks}
                  views={liveNetworks}
                  t0Name={t0Name}
                  components={zpod.components ?? []}
                  zpodName={zpod.name}
                  endpointNetwork={endpointFull?.endpoints.network ?? null}
                />
                </FitToHeight>
              </CardContent>
            </Card>
        ) : (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">No networks yet: the topology appears once the zPod's networks exist.</CardContent>
          </Card>
        )
      )}

      {tab === "overview" && (
        <div className="space-y-6">
          <ZpodGlance zpod={zpod} onOpenActivity={() => setTab("activity")} />
        <div className="grid items-stretch gap-6 xl:grid-cols-2">
          {/* Basic Info */}
            <Card className="h-full">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Server className="h-4 w-4" />
                  Basic Info
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-0">
                <DetailRow label="Name" value={zpod.name} />
                <DetailRow label="Domain" value={zpod.domain} mono />
                <DetailRow
                  label="DNS"
                  value={
                    mgmtNetwork ? (
                      <span className="font-mono">
                        {cidrToZcoreIp(mgmtNetwork.cidr)}
                        <span className="text-amber-400/80 font-sans ml-1">(zcore)</span>
                      </span>
                    ) : "—"
                  }
                />
                <DetailRow label="Profile" value={<ProfileLink name={zpod.profile} />} />
                <DetailRow
                  label="Endpoint"
                  value={
                    endpointFull ? (
                      <div>
                        <EndpointLink endpoint={zpod.endpoint} className="font-bold text-foreground" />
                        <div className="text-muted-foreground text-xs">{endpointFull.endpoints.compute.hostname} (compute)</div>
                        <div className="text-muted-foreground text-xs">{endpointFull.endpoints.network.hostname} (network)</div>
                      </div>
                    ) : (
                      <EndpointLink endpoint={zpod.endpoint} />
                    )
                  }
                />
                <DetailRow label="Description" value={zpod.description ?? "—"} />
                <DetailRow label="Owner(s)" value={<OwnerLinks zpod={zpod} />} />
                <Separator className="my-2" />
                <PasswordRow value={zpod.password} />
                <Separator className="my-2" />
                <DetailRow label="Features" value={featureStr} />
                <DetailRow
                  label="Created"
                  value={formatDateTime(zpod.creation_date)}
                />
                <DetailRow
                  label="Last Modified"
                  value={
                    zpod.last_modified_date
                      ? formatDateTime(zpod.last_modified_date)
                      : "—"
                  }
                />
                <DetailRow
                  label="Status"
                  value={statusBadgeElement}
                />
              </CardContent>
            </Card>
          {/* Permissions */}
          <Card className="h-full">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4" />
                Permissions
                {!isMaintainer && (
                  <Badge variant="outline" className="ml-1 text-[10px] font-normal">
                    Read-only
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {permissionLevels.map((level) => {
                const entry = permissionsByLevel.get(level)!
                return (
                  <div key={level} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={
                            level === "OWNER"
                              ? "border-amber-500/50 text-amber-300"
                              : level === "ADMIN"
                              ? "border-purple-500/50 text-purple-300"
                              : "border-blue-500/50 text-blue-300"
                          }
                        >
                          {level}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {entry.users.length} user{entry.users.length !== 1 && "s"}
                          {", "}
                          {entry.groups.length} group{entry.groups.length !== 1 && "s"}
                        </span>
                      </div>
                      {isMaintainer && (
                        <div className="flex gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 h-7"
                            onClick={() => {
                              setPermAddSelection("")
                              setPermAddTarget({ permission: level, kind: "user" })
                            }}
                          >
                            <Plus className="h-3 w-3" />
                            Add user
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 h-7"
                            onClick={() => {
                              setPermAddSelection("")
                              setPermAddTarget({ permission: level, kind: "group" })
                            }}
                          >
                            <Plus className="h-3 w-3" />
                            Add group
                          </Button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {entry.users.length === 0 && entry.groups.length === 0 ? (
                        <span className="text-xs text-muted-foreground italic">No assignments</span>
                      ) : (
                        <>
                          {entry.users.map((u) => (
                            <Badge
                              key={`u-${u.id}`}
                              variant="secondary"
                              className="gap-1 pr-1 font-normal"
                            >
                              <UserIcon className="h-3 w-3" />
                              {u.username}
                              {isMaintainer && (
                                <IconTooltip label="Remove user">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-4 w-4 ml-0.5 text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      setPermRemoveTarget({
                                        permission: level,
                                        kind: "user",
                                        id: u.id,
                                        name: u.username,
                                      })
                                    }
                                  >
                                    <X className="h-3 w-3" />
                                  </Button>
                                </IconTooltip>
                              )}
                            </Badge>
                          ))}
                          {entry.groups.map((g) => (
                            <Badge
                              key={`g-${g.id}`}
                              variant="secondary"
                              className="gap-1 pr-1 font-normal"
                            >
                              <UsersIcon className="h-3 w-3" />
                              {g.name}
                              {isMaintainer && (
                                <IconTooltip label="Remove group">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-4 w-4 ml-0.5 text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      setPermRemoveTarget({
                                        permission: level,
                                        kind: "group",
                                        id: g.id,
                                        name: g.name,
                                      })
                                    }
                                  >
                                    <X className="h-3 w-3" />
                                  </Button>
                                </IconTooltip>
                              )}
                            </Badge>
                          ))}
                        </>
                      )}
                    </div>
                    {level !== permissionLevels[permissionLevels.length - 1] && (
                      <Separator className="mt-3" />
                    )}
                  </div>
                )
              })}
            </CardContent>
          </Card>
        </div>
        </div>
      )}

      {tab === "components" && (
        <>
          {/* Components */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Server className="h-4 w-4" />
                  Components
                  {(zpod.components?.length ?? 0) > 0 && (
                    <Badge variant="outline" className="ml-1">
                      {zpod.components.length}
                    </Badge>
                  )}
                </CardTitle>
                {isMaintainer &&
                  (inMaintenance ? (
                    <MaintenanceButton endpoints={zpod.endpoint ? [zpod.endpoint] : []} label="Add Component" />
                  ) : (
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowAddComponent(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Component
                    </Button>
                  ))}
              </div>
            </CardHeader>
            <CardContent>
              {(zpod.components?.length ?? 0) > 0 ? (
                <ZpodComponentsTable
                  components={zpod.components}
                  password={zpod.password ?? null}
                  canRemove={isMaintainer && !inMaintenance}
                  onRemove={setDeleteCompTarget}
                />
              ) : (
                <p className="text-sm text-muted-foreground">No components</p>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {tab === "networks" && (
        <div className="space-y-6">
          {/* Networks: table and topology tabs, full width */}
          <ZpodNetworksCard
            zpod={zpod}
            pool={endpointFull?.endpoints.network.networks ?? null}
            t0Name={t0Name}
            isMaintainer={isMaintainer}
            isSuperadmin={isSuperadmin}
            zcoreActive={zcoreActive}
            zcoreVersion={zcoreVersion}
            features={networkFeatures}
            dnsEntries={dnsEntries}
            live={liveNetworks}
            liveFailed={liveNetworksFailed}
            onRefresh={loadZpod}
          />
          {/* DNS Entries — only shown when zcore is ACTIVE (it's the DNS server) */}
          {zcoreActive && (<Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Globe className="h-4 w-4" />
                  DNS Entries
                  {dnsEntries.length > 0 && (
                    <Badge variant="outline" className="ml-1">
                      {dnsEntries.length}
                    </Badge>
                  )}
                </CardTitle>
                {isMaintainer && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setShowAddDns(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add DNS Entry
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {dnsEntries.length > 0 ? (
                // same row style as the Components tab: grid, small caps headers, unbroken dividers
                <div className="grid grid-cols-[minmax(10rem,1fr)_8rem_minmax(0,2fr)_auto] text-sm">
                  {["Hostname", "IP", "FQDN", ""].map((h) => (
                    <div key={h || "actions"} className="border-b border-[#45475a] pb-2 pr-5 text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
                      {h}
                    </div>
                  ))}
                  {[...dnsEntries]
                    .filter((e) => e.hostname !== "localhost" && !(e.hostname.includes(".") && e.hostname.startsWith("zcore")))
                    .sort((a, b) => {
                      const ipToNum = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0)
                      return ipToNum(a.ip) - ipToNum(b.ip)
                    })
                    .map((entry) => {
                      const isProtected = zcoreHostnames.has(entry.hostname)
                      const isFqdn = entry.hostname.includes(".")
                      const cell = "flex min-h-[2.75rem] items-center border-b border-[#45475a] py-2 pr-5 last:pr-0"
                      return (
                        <div key={`${entry.ip}-${entry.hostname}`} className="contents">
                          <div className={cn(cell, "font-mono font-semibold")}>{entry.hostname}</div>
                          <div className={cn(cell, "font-mono")}>{entry.ip}</div>
                          <div className={cell}>
                            <CopyChip value={isFqdn ? entry.hostname : `${entry.hostname}.${zpod.domain}`} what="FQDN" />
                          </div>
                          <div className={cn(cell, "justify-end")}>
                            {isMaintainer && !isProtected && (
                              <IconTooltip label="Remove DNS entry">
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 text-destructive hover:text-destructive"
                                  onClick={() => setDeleteDnsTarget(entry)}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </IconTooltip>
                            )}
                          </div>
                        </div>
                      )
                    })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No DNS entries</p>
              )}
            </CardContent>
          </Card>)}
        </div>
      )}

      {tab === "storage" && (
        <>
          {/* Storage: zcore's disks, the storages on them and their NFS exports */}
          <ZpodStorageCard
            zpodId={zpod.id}
            zpodName={zpod.name}
            zcoreFqdn={zcoreComp?.fqdn ?? `zcore.${zpod.domain}`}
            isMaintainer={isMaintainer}
            zcoreActive={zcoreActive}
            networks={(liveNetworks ?? zpod.networks ?? []).map((n) => ({ name: n.name ?? n.cidr, cidr: n.cidr }))}
          />
        </>
      )}

      {tab === "usage" && <ZpodResourcesCard key={`res-${zpod.id}`} zpod={zpod} />}

      {tab === "activity" && <ZpodActivityCard key={zpod.id} zpodId={zpod.id} zpodName={zpod.name} zpodStatus={zpod.status} />}

      {/* Add permission user/group dialog */}
      <Dialog open={permAddTarget != null} onOpenChange={(open) => !open && closePermAddDialog()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Add {permAddTarget?.kind === "user" ? "user" : "group"} to{" "}
              {permAddTarget?.permission}
            </DialogTitle>
            <DialogDescription>
              Grant {permAddTarget?.permission} permission on this zPod to a{" "}
              {permAddTarget?.kind === "user" ? "user" : "permission group"}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">
                {permAddTarget?.kind === "user" ? "User" : "Group"}
              </Label>
              <Select value={permAddSelection} onValueChange={setPermAddSelection}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      addCandidates.length === 0
                        ? `No ${permAddTarget?.kind === "user" ? "users" : "groups"} available`
                        : `Select a ${permAddTarget?.kind === "user" ? "user" : "group"}`
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {addCandidates.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closePermAddDialog} disabled={permMutating}>
              Cancel
            </Button>
            <Button onClick={handlePermAdd} disabled={!permAddSelection || permMutating}>
              {permMutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove permission user/group confirmation */}
      <Dialog
        open={permRemoveTarget != null}
        onOpenChange={(open) => !open && setPermRemoveTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Remove {permRemoveTarget?.kind === "user" ? "user" : "group"} from{" "}
              {permRemoveTarget?.permission}
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to revoke {permRemoveTarget?.permission} permission from{" "}
              <span className="font-semibold">{permRemoveTarget?.name}</span>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPermRemoveTarget(null)}
              disabled={permMutating}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={handlePermRemove} disabled={permMutating}>
              {permMutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add DNS entry dialog */}
      <Dialog open={showAddDns} onOpenChange={setShowAddDns}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add DNS Entry</DialogTitle>
            <DialogDescription>
              Add a DNS record to this zPod. Both hostname and IP address are required.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Hostname *</Label>
              <Input
                className="text-xs"
                value={dnsHostname}
                placeholder="e.g. myhost"
                onChange={(e) => setDnsHostname(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">IP Address *</Label>
              <Input
                className="text-xs font-mono"
                value={dnsIp}
                placeholder="e.g. 10.1.1.42"
                onChange={(e) => setDnsIp(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDns(false)} disabled={addingDns}>
              Cancel
            </Button>
            <Button onClick={handleAddDns} disabled={!dnsHostname.trim() || !dnsIp.trim() || addingDns}>
              {addingDns && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Add Entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete DNS entry confirmation */}
      <Dialog open={deleteDnsTarget != null} onOpenChange={() => setDeleteDnsTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove DNS Entry</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove the DNS entry{" "}
              <span className="font-semibold">{deleteDnsTarget?.hostname}</span>{" "}
              ({deleteDnsTarget?.ip})? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDnsTarget(null)} disabled={deletingDns}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteDns} disabled={deletingDns}>
              {deletingDns && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete component confirmation */}
      <Dialog open={deleteCompTarget != null} onOpenChange={() => setDeleteCompTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Component</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{" "}
              <span className="font-semibold">
                {deleteCompTarget?.hostname ?? deleteCompTarget?.component.component_uid}
              </span>{" "}
              from this zPod? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteCompTarget(null)}
              disabled={deletingComponent}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteComponent}
              disabled={deletingComponent}
            >
              {deletingComponent && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add component dialog */}
      <AddComponentDialog
        open={showAddComponent}
        onOpenChange={setShowAddComponent}
        components={allComponents}
        networks={liveNetworks ?? zpod.networks ?? []}
        hasVcenter={(zpod.components ?? []).some((c) => extractComponentType(c.component.component_uid) === "vcsa")}
        saving={addingComponent}
        onSave={handleAddComponent}
      />
    </div>
  )
}

