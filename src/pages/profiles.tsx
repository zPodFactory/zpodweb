import { useCallback, useEffect, useState, useMemo } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import { toast } from "sonner"
import { IconTooltip } from "@/components/icon-tooltip"
import { ChevronDown, ClipboardCopy, Info, Pencil, Plus, Store, Trash2, Upload } from "lucide-react"
import { ProfileEditorDialog } from "@/components/profile-editor-dialog"
import { ProfileImportDialog } from "@/components/profile-import-dialog"
import { useAuthStore } from "@/stores/auth-store"
import { ProfileTrunk } from "@/components/profile-trunk"
import { apiErrorDetail, cn, copyToClipboard, displayTimeZone } from "@/lib/utils"
import { flattenProfileItems } from "@/lib/profile-utils"
import { profileFootprint, type Footprint } from "@/lib/footprint"
import { ProfileFootprint } from "@/components/profile-footprint"
import { FLASH_CARD } from "@/hooks/use-flash-focus"
import type { ComponentFull, Profile, ProfileItem, ProfileItemCreate, ProfileUse } from "@/types"
import { SELECTED_TILE, StatTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { HintTree } from "@/components/tree-trunk"
import { ProfileLink } from "@/components/entity-links"
import { missingComponents } from "@/lib/profile-readiness"
import { formatDuration } from "@/lib/stats"
import { formatDateTime } from "@/lib/utils"
import { timeAgo } from "@/lib/zpod-utils"


/** A profile item as zcli writes it: the fields that are set, nulls left out */
function exportItem(item: ProfileItem): Record<string, unknown> {
  return Object.fromEntries(Object.entries(item).filter(([, v]) => v != null))
}

type SortKey = "name" | "deploys" | "footprint"

/** A profile's use as small tiles: zPods active (→ the filtered list), success, median deploy and its
 *  size per zPod; the detail behind each figure on hover */
function UseTiles({ use, footprint }: { use: ProfileUse | undefined; footprint: Footprint }) {
  const navigate = useNavigate()
  const rate = use?.success_rate ?? null
  const runs = use?.runs_30d ?? 0
  const failed = use?.failed_30d ?? 0
  const rateColor = rate == null ? undefined : rate >= 90 ? "#a6e3a1" : rate >= 70 ? "#f9e2af" : "#f38ba8"
  const plus = footprint.partial ? "+" : ""
  const tile = (label: string, value: React.ReactNode, hint: React.ReactNode | null, color?: string, onClick?: () => void) => {
    const Tag = onClick ? "button" : "div"
    const body = (
      <Tag
        type={onClick ? "button" : undefined}
        onClick={onClick}
        className={cn("flex w-full min-w-0 items-baseline justify-between gap-2 rounded-lg bg-background px-3 py-2 text-left", onClick && "transition-colors hover:bg-[#181825]")}
      >
        <span className="truncate text-[11px] text-muted-foreground">{label}</span>
        <span className="shrink-0 text-sm font-semibold tabular-nums" style={color ? { color } : undefined}>
          {value}
        </span>
      </Tag>
    )
    return hint ? (
      <StatHint hint={hint} className="block min-w-0">
        {body}
      </StatHint>
    ) : (
      body
    )
  }
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" onClick={(e) => e.stopPropagation()}>
      {tile(
        "zPods active",
        use?.active_zpods ?? 0,
        <HintCard
          title="zPods"
          rows={[
            { label: "active now", value: use?.active_zpods ?? 0 },
            { label: "deployed in 30 days", value: use?.deploys_30d ?? 0 },
            { label: "last deployed", value: use?.last_deployed ? `${timeAgo(use.last_deployed)} · ${formatDateTime(use.last_deployed)}` : "never" },
            { label: "", value: "Click to list them on the zPods page" },
          ]}
        />,
        "#89b4fa",
        use ? () => navigate(`/zpods?profile=${encodeURIComponent(use.profile)}`) : undefined,
      )}
      {tile(
        "Success",
        rate == null ? "—" : `${rate.toFixed(0)}%`,
        <HintCard
          title="Deploy runs, 30 days"
          rows={
            runs
              ? [
                  { label: "succeeded", value: runs - failed, color: "#a6e3a1" },
                  { label: "failed", value: failed, color: "#f38ba8" },
                ]
              : [{ label: "", value: "No deploy run in 30 days" }]
          }
        />,
        rateColor,
      )}
      {tile("Median deploy", use?.deploy_p50_seconds != null ? formatDuration(use.deploy_p50_seconds) : "—", null)}
      {tile(
        "Size per zPod",
        `${footprint.vcpu}${plus} vCPU · ${Math.round(footprint.vmem)}${plus} GB`,
        <ProfileFootprint f={footprint} />,
      )}
    </div>
  )
}

export function ProfilesPage() {
  const {
    fetchProfiles,
    fetchComponents,
    fetchProfileUse,
    fetchStatsLibrary,
    createProfile,
    updateProfile,
    deleteProfile,
  } = useApi()
  const { user } = useAuthStore()
  const isSuperadmin = user?.superadmin ?? false
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [components, setComponents] = useState<ComponentFull[]>([])
  const componentsByUid = useMemo(() => new Map(components.map((c) => [c.component_uid, c])), [components])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [uses, setUses] = useState<Map<string, ProfileUse>>(new Map())
  const [sizes, setSizes] = useState<Map<string, number | null>>(new Map())
  const [sortKey, setSortKey] = useState<SortKey>("name")
  const [onlyUnused, setOnlyUnused] = useState(false)
  const [onlyNotReady, setOnlyNotReady] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Editor dialog state
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null)
  const [saving, setSaving] = useState(false)

  // Import dialog state
  const [importOpen, setImportOpen] = useState(false)
  const [importing, setImporting] = useState(false)

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Deep-link: auto-expand profile from ?profile=Name query param
  const [searchParams, setSearchParams] = useSearchParams()
  const highlightName = searchParams.get("profile")
  // The deep-linked profile, outlined for a few seconds like a focused group or endpoint
  const [flashProfile, setFlashProfile] = useState<number | null>(null)

  const loadProfiles = useCallback(() => {
    fetchProfiles().then(setProfiles).catch(() => {})
    fetchProfileUse()
      .then((u) => {
        setUses(new Map(u.map((x) => [x.profile, x])))
        setNowMs(Date.now())
      })
      .catch(() => {})
  }, [fetchProfiles, fetchProfileUse])

  useEffect(() => {
    const tz = displayTimeZone()
    fetchProfileUse().then((u) => setUses(new Map(u.map((x) => [x.profile, x])))).catch(() => {})
    fetchStatsLibrary("30d", tz)
      .then((l) => setSizes(new Map((l.usage ?? []).map((c) => [c.component_uid, c.size_gb]))))
      .catch(() => {})
  }, [fetchProfileUse, fetchStatsLibrary])

  // per profile: items, recorded footprint, what's missing, use
  // how many profiles name each component: the ones only one profile uses can go with it
  const profilesPerUid = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of profiles) for (const uid of new Set(flattenProfileItems(p.profile).map((i) => i.component_uid))) m.set(uid, (m.get(uid) ?? 0) + 1)
    return m
  }, [profiles])
  const rows = useMemo(
    () =>
      profiles.map((p) => {
        const items = flattenProfileItems(p.profile)
        const footprint = profileFootprint(items, componentsByUid)
        const use = uses.get(p.name)
        const lastMs = use?.last_deployed ? Date.parse(use.last_deployed) : 0
        return {
          ...p,
          items,
          footprint,
          missing: components.length ? missingComponents(items, componentsByUid) : [],
          use,
          unused: !use || (use.deploys_30d === 0 && use.active_zpods === 0) || nowMs - lastMs > 30 * 86_400_000,
          onlyHere: [...new Set(items.map((i) => i.component_uid))].filter((u) => profilesPerUid.get(u) === 1),
          deploys: use?.deploys_30d ?? 0,
        }
      }),
    [profiles, componentsByUid, components.length, uses, nowMs, profilesPerUid],
  )
  const shown = rows
    .filter((r) => (!onlyUnused || r.unused) && (!onlyNotReady || r.missing.length > 0))
    .sort((a, b) => (sortKey === "deploys" ? b.deploys - a.deploys : sortKey === "footprint" ? b.footprint.vmem - a.footprint.vmem || b.footprint.vcpu - a.footprint.vcpu : 0) || a.name.localeCompare(b.name))
  const used = rows.filter((r) => !r.unused)
  const top = [...rows].sort((a, b) => b.deploys - a.deploys)[0]
  const runs = rows.reduce((a, r) => a + (r.use?.runs_30d ?? 0), 0)
  const failedRuns = rows.reduce((a, r) => a + (r.use?.failed_30d ?? 0), 0)
  const medians = rows.flatMap((r) => (r.use?.deploy_p50_seconds != null ? [r.use.deploy_p50_seconds] : [])).sort((a, b) => a - b)

  useEffect(() => {
    Promise.all([fetchProfiles(), fetchComponents()])
      .then(([p, c]) => {
        setProfiles(p)
        setComponents(c)
      })
      .catch(() => toast.error("Failed to fetch data"))
      .finally(() => setLoading(false))
  }, [fetchProfiles, fetchComponents])

  usePolling(loadProfiles)

  // Auto-expand the profile specified in the URL query param
  useEffect(() => {
    if (!highlightName || profiles.length === 0) return
    const match = profiles.find((p) => p.name === highlightName)
    if (match) {
      setExpanded((prev) => new Set(prev).add(match.id))
      setFlashProfile(match.id)
      // Clean up the query param
      setSearchParams((prev) => {
        prev.delete("profile")
        return prev
      }, { replace: true })
      // Scroll to the profile card after render
      setTimeout(() => {
        document.getElementById(`profile-${match.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
      }, 100)
    }
  }, [highlightName, profiles, setSearchParams])

  // The outline fades after a few seconds, or at the first click anywhere
  useEffect(() => {
    if (flashProfile === null) return
    const clear = () => setFlashProfile(null)
    const timer = setTimeout(clear, 3000)
    document.addEventListener("pointerdown", clear)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("pointerdown", clear)
    }
  }, [flashProfile])

  const handleCreate = () => {
    setEditingProfile(null)
    setEditorOpen(true)
  }

  const handleEdit = (profile: Profile) => {
    setEditingProfile(profile)
    setEditorOpen(true)
  }

  const handleSave = async (
    name: string,
    profileData: (ProfileItemCreate | ProfileItemCreate[])[]
  ) => {
    setSaving(true)
    try {
      if (editingProfile) {
        const payload: { name?: string; profile: typeof profileData } = { profile: profileData }
        // Only send name if it changed to avoid unique constraint conflict
        if (name !== editingProfile.name) payload.name = name
        await updateProfile(editingProfile.id, payload)
        toast.success(`Profile "${name}" updated`)
      } else {
        await createProfile({ name, profile: profileData })
        toast.success(`Profile "${name}" created`)
      }
      setEditorOpen(false)
      loadProfiles()
    } catch (err) {
      // zpodapi says why (an unknown component, a host_id outside the network…)
      toast.error(
        editingProfile
          ? `Failed to update profile "${name}"`
          : `Failed to create profile "${name}"`,
        { description: apiErrorDetail(err) }
      )
    } finally {
      setSaving(false)
    }
  }

  const handleCopyJson = async (profile: Profile) => {
    const exportData = {
      name: profile.name,
      profile: profile.profile.map((step) => (Array.isArray(step) ? step.map(exportItem) : exportItem(step))),
    }
    const ok = await copyToClipboard(JSON.stringify(exportData, null, 2))
    if (ok) toast.success(`Copied "${profile.name}" JSON to clipboard`)
    else toast.error("Failed to copy to clipboard")
  }

  const handleImport = async (
    name: string,
    profileData: (ProfileItemCreate | ProfileItemCreate[])[]
  ) => {
    setImporting(true)
    try {
      await createProfile({ name, profile: profileData })
      toast.success(`Profile "${name}" imported`)
      setImportOpen(false)
      loadProfiles()
    } catch (err) {
      toast.error(`Failed to import profile "${name}"`, { description: apiErrorDetail(err) })
    } finally {
      setImporting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteProfile(deleteTarget.id)
      toast.success(`Profile "${deleteTarget.name}" deleted`)
      setDeleteTarget(null)
      loadProfiles()
    } catch (err) {
      toast.error(`Failed to delete profile "${deleteTarget.name}"`, { description: apiErrorDetail(err) })
    } finally {
      setDeleting(false)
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
          <h1 className="text-2xl font-bold tracking-tight">Profiles</h1>
          <Badge variant="outline">{profiles.length} total</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5 border-[#89b4fa]/40 text-[#89b4fa] hover:text-[#89b4fa]" asChild>
            <Link to="/profiles/marketplace">
              <Store className="h-3.5 w-3.5" />
              Browse Marketplace
            </Link>
          </Button>
          {isSuperadmin && (
            <>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setImportOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                Import Profile
              </Button>
              <Button size="sm" className="gap-1.5" onClick={handleCreate}>
                <Plus className="h-3.5 w-3.5" />
                Create Profile
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Profiles"
          color="#89b4fa"
          value={rows.length}
          caption={`${used.length} used in 30 d · ${rows.length - used.length} unused`}
          onClick={() => setOnlyUnused(!onlyUnused)}
          className={cn(onlyUnused && SELECTED_TILE)}
          bar={{ value: used.length, of: Math.max(1, rows.length) }}
        />
        <StatTile
          label="Most deployed"
          color="#cba6f7"
          value={top && top.deploys ? top.name : "—"}
          unit={top && top.deploys ? String(top.deploys) : undefined}
          caption="deploys in 30 d"
          bar={top && top.deploys ? { value: top.deploys, of: Math.max(1, rows.reduce((a, r) => a + r.deploys, 0)) } : undefined}
          hint={<HintTree title="Deploys, 30 days" items={[...rows].sort((a, b) => b.deploys - a.deploys).slice(0, 5).map((r) => ({ key: r.name, label: <ProfileLink name={r.name} />, value: r.deploys }))} />}
        />
        <StatTile
          label="Deploy success"
          color={runs && (runs - failedRuns) / runs >= 0.9 ? "#a6e3a1" : "#f9e2af"}
          value={runs ? (((runs - failedRuns) / runs) * 100).toFixed(0) : "—"}
          unit={runs ? "%" : undefined}
          caption={`${runs - failedRuns} of ${runs} deploys`}
          bar={runs ? { value: runs - failedRuns, of: runs } : undefined}
        />
        <StatTile
          label="Median deploy"
          color="#94e2d5"
          value={medians.length ? formatDuration(medians[Math.floor(medians.length / 2)]) : "—"}
          caption="all profiles, 30 d"
          bar={medians.length ? { value: medians[Math.floor(medians.length / 2)], of: medians[medians.length - 1] } : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <div role="group" aria-label="Sort" className="mr-auto inline-flex rounded-lg bg-card p-1">
          {(["name", "deploys", "footprint"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={sortKey === k} onClick={() => setSortKey(k)} className={cn("rounded-md px-3 py-1.5 capitalize", sortKey === k ? "bg-[#45475a] font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {k}
            </button>
          ))}
        </div>
        {(onlyUnused || onlyNotReady) && <span className="text-xs text-muted-foreground">{shown.length} of {rows.length}</span>}
        <button type="button" aria-pressed={onlyUnused} onClick={() => setOnlyUnused(!onlyUnused)} className={cn("rounded-full border px-3 py-1", onlyUnused ? "border-[#f9e2af]/60 bg-[#f9e2af]/10 text-[#f9e2af]" : "text-muted-foreground hover:text-foreground")}>
          Unused 30 d
        </button>
        <button type="button" aria-pressed={onlyNotReady} onClick={() => setOnlyNotReady(!onlyNotReady)} className={cn("rounded-full border px-3 py-1", onlyNotReady ? "border-[#f38ba8]/60 bg-[#f38ba8]/10 text-[#f38ba8]" : "text-muted-foreground hover:text-foreground")}>
          Not ready
        </button>
      </div>

      {profiles.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-center text-sm text-muted-foreground">
              No profiles found
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {shown.map((profile) => {
            const { items, footprint, missing, use, unused, onlyHere } = profile
            const isExpanded = expanded.has(profile.id)
            return (
              <Card
                key={profile.id}
                id={`profile-${profile.id}`}
                // scroll-mt: the deep-link scroll stops below the sticky header, outline visible
                className={cn("scroll-mt-20 transition-shadow duration-500", profile.id === flashProfile && FLASH_CARD)}
              >
                <CardHeader
                  className="cursor-pointer px-4 py-2.5"
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev)
                      if (isExpanded) next.delete(profile.id)
                      else next.add(profile.id)
                      return next
                    })
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="min-w-0 truncate text-base">{profile.name}</CardTitle>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                      {missing.length ? (
                        <StatHint
                          hint={<HintTree title="A deploy would fail" items={missing.map((m) => ({ label: m.uid, value: <span className="font-normal text-muted-foreground">{m.reason}</span>, color: "#f38ba8" }))} />}
                        >
                          <span className="rounded-full bg-[#f38ba8] px-2 py-0.5 text-[11px] font-bold text-[#1e1e2e]">{missing.length} missing</span>
                        </StatHint>
                      ) : null}
                      {unused && (
                        <StatHint
                          hint={
                            <HintCard
                              title={use?.last_deployed ? `Last deployed ${formatDateTime(use.last_deployed)}` : "Never deployed"}
                              rows={onlyHere.length ? [{ label: "only this profile uses", value: onlyHere.join(", ") }, { label: "", value: "deleting the profile lets them be reclaimed (Metrics)" }] : [{ label: "", value: "every component is shared with another profile" }]}
                            />
                          }
                        >
                          <span className="rounded-full bg-[#f9e2af] px-2 py-0.5 text-[11px] font-bold text-[#1e1e2e]">unused 30 d</span>
                        </StatHint>
                      )}
                      {!isExpanded && (
                        <StatHint
                          className="inline-flex text-[#89b4fa] hover:text-[#b4befe]"
                          hint={
                            <HintCard
                              title={`${profile.name} · usage`}
                              rows={[
                                { label: "success", value: use?.success_rate == null ? "—" : `${use.success_rate.toFixed(0)}%`, color: use?.success_rate == null ? undefined : use.success_rate >= 90 ? "#a6e3a1" : use.success_rate >= 70 ? "#f9e2af" : "#f38ba8" },
                                { label: "median deploy", value: use?.deploy_p50_seconds != null ? formatDuration(use.deploy_p50_seconds) : "—" },
                              ]}
                            />
                          }
                        >
                          <Info className="h-4 w-4" aria-label="Usage" />
                        </StatHint>
                      )}
                      <StatHint hint={<ProfileFootprint f={footprint} />}>
                        <span className="rounded border border-[#89b4fa]/40 bg-[#89b4fa]/10 px-1.5 py-0.5 text-xs text-[#89b4fa]">
                          {footprint.vms} component{footprint.vms === 1 ? "" : "s"}
                        </span>
                      </StatHint>
                      <IconTooltip label="Copy JSON">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleCopyJson(profile)
                          }}
                        >
                          <ClipboardCopy className="h-3 w-3" />
                        </Button>
                      </IconTooltip>
                      {isSuperadmin && (
                        <>
                          <IconTooltip label="Edit profile">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleEdit(profile)
                              }}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                          </IconTooltip>
                          <IconTooltip label="Delete profile">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={(e) => {
                                e.stopPropagation()
                                setDeleteTarget(profile)
                              }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </IconTooltip>
                        </>
                      )}
                      <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", isExpanded && "rotate-180")} aria-label={isExpanded ? "Collapse" : "Expand"} />
                    </div>
                  </div>
                </CardHeader>
                {isExpanded && (
                  <CardContent className="space-y-4 px-4 pb-4">
                    <UseTiles use={use} footprint={footprint} />
                    <ProfileTrunk items={items} components={componentsByUid} sizes={sizes} />
                  </CardContent>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {/* Profile editor dialog */}
      <ProfileEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        profile={editingProfile}
        components={components}
        saving={saving}
        onSave={handleSave}
      />

      {/* Profile import dialog */}
      <ProfileImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        components={components}
        onImport={handleImport}
        saving={importing}
      />

      <ConfirmationDialog
        open={deleteTarget != null}
        onOpenChange={() => setDeleteTarget(null)}
        title="Delete Profile"
        description={<>Are you sure you want to delete{" "}<span className="font-semibold">{deleteTarget?.name}</span>? This action cannot be undone.</>}
        onConfirm={handleDelete}
        loading={deleting}
        confirmText="Delete"
      />
    </div>
  )
}
