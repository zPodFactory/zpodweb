import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { FLASH_CARD, useFlashFocus } from "@/hooks/use-flash-focus"
import { useAuthStore } from "@/stores/auth-store"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import { PickItemDialog } from "@/components/pick-item-dialog"
import { IconTooltip } from "@/components/icon-tooltip"
import { toast } from "sonner"
import {
  Loader2,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  X,
} from "lucide-react"
import { apiErrorDetail, cn } from "@/lib/utils"
import type { AccessGraph, PermissionGroup, User, UserActivity } from "@/types"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { UsersTab } from "@/pages/users"
import { UserTiles } from "@/components/user-tiles"
import { userRow } from "@/lib/user-filters"
import { PageTabs } from "@/components/page-tabs"
import { useTabParam } from "@/hooks/use-tab-param"
import { StatTile } from "@/components/stats/stat-tile"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { HintTree } from "@/components/tree-trunk"
import { CheckAccess, EndpointsMatrix, ZpodsMatrix } from "@/components/access-views"
import { AccessGrants } from "@/components/access-grants"
import { impact } from "@/lib/access"
import { formatDateTime } from "@/lib/utils"

const ACCESS_TABS = [
  { key: "overview", label: "Overview" },
  { key: "users", label: "Users" },
  { key: "groups", label: "Groups" },
  { key: "grants", label: "Grants" },
  { key: "endpoints", label: "Endpoints matrix" },
  { key: "zpods", label: "zPods matrix" },
  { key: "check", label: "Access Map" },
] as const
type AccessTab = (typeof ACCESS_TABS)[number]["key"]

/** What a removal takes away, under its confirmation */
function ImpactList({ items }: { items: ReturnType<typeof impact> }) {
  if (!items.length) return <p className="mt-2 text-xs text-[#a6e3a1]">Nobody loses access: every right is also held another way.</p>
  return (
    <div className="mt-2 space-y-1 rounded-md border border-[#fab387]/40 bg-[#fab387]/5 p-2 text-xs">
      {items.map((i) => (
        <div key={i.user}>
          <span className="font-mono font-semibold">{i.user}</span> loses{" "}
          {[i.endpoints.length && `endpoint${i.endpoints.length > 1 ? "s" : ""} ${i.endpoints.join(", ")}`, i.zpods.length && `zPod${i.zpods.length > 1 ? "s" : ""} ${i.zpods.join(", ")}`]
            .filter(Boolean)
            .join(" and ")}
        </div>
      ))}
    </div>
  )
}

export function GroupsPage() {
  const { fetchAccessGraph, fetchUsersActivity } = useApi()
  const [graph, setGraph] = useState<AccessGraph | null>(null)
  const [activity, setActivity] = useState<Map<number, UserActivity>>(new Map())
  // When the activity arrived, for the users' idle days without reading the clock while rendering
  const [activityAt, setActivityAt] = useState(0)
  const navigate = useNavigate()
  const {
    fetchPermissionGroups,
    fetchUsers,
    createPermissionGroup,
    renamePermissionGroup,
    deletePermissionGroup,
    addPermissionGroupUser,
    removePermissionGroupUser,
  } = useApi()
  const isSuperadmin = useAuthStore((s) => s.user?.superadmin ?? false)
  const tabs = ACCESS_TABS.filter((t) => isSuperadmin || t.key === "users" || t.key === "groups")
  const [tab, setTab] = useTabParam<AccessTab>(tabs)

  const [groups, setGroups] = useState<PermissionGroup[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const { sorted } = useSort(groups, "name")

  // Create / rename dialog
  const [editorOpen, setEditorOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<PermissionGroup | null>(null)
  const [formName, setFormName] = useState("")
  const [saving, setSaving] = useState(false)

  const [addMemberTarget, setAddMemberTarget] = useState<PermissionGroup | null>(null)
  const [removeMemberTarget, setRemoveMemberTarget] = useState<{ group: PermissionGroup; user: User } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PermissionGroup | null>(null)
  const [mutating, setMutating] = useState(false)

  const loadAccess = useCallback(() => {
    if (!isSuperadmin) return
    fetchAccessGraph().then(setGraph).catch(() => {})
    fetchUsersActivity()
      .then((a) => {
        setActivity(new Map(a.map((x) => [x.user_id, x])))
        setActivityAt(Date.now())
      })
      .catch(() => {})
  }, [isSuperadmin, fetchAccessGraph, fetchUsersActivity])

  const loadData = useCallback(() => {
    fetchPermissionGroups().then(setGroups).catch(() => {})
    // Only superadmins can list every user, and only they need to
    if (isSuperadmin) fetchUsers().then(setUsers).catch(() => {})
    loadAccess()
  }, [fetchPermissionGroups, fetchUsers, isSuperadmin, loadAccess])

  useEffect(() => {
    loadAccess()
  }, [loadAccess])

  useEffect(() => {
    Promise.all([
      fetchPermissionGroups().then(setGroups),
      isSuperadmin ? fetchUsers().then(setUsers).catch(() => setUsers([])) : null,
    ])
      .catch(() => toast.error("Failed to fetch permission groups"))
      .finally(() => setLoading(false))
  }, [fetchPermissionGroups, fetchUsers, isSuperadmin])

  usePolling(loadData)

  const handleCreate = () => {
    setEditTarget(null)
    setFormName("")
    setEditorOpen(true)
  }

  const handleRename = (group: PermissionGroup) => {
    setEditTarget(group)
    setFormName(group.name)
    setEditorOpen(true)
  }

  const handleSave = async () => {
    const name = formName.trim()
    setSaving(true)
    try {
      if (editTarget) {
        await renamePermissionGroup(editTarget.id, { name })
        toast.success(`Group "${editTarget.name}" renamed to "${name.toLowerCase()}"`)
      } else {
        const created = await createPermissionGroup({ name })
        toast.success(`Group "${created.name}" created`)
      }
      setEditorOpen(false)
      loadData()
    } catch (err) {
      toast.error(editTarget ? "Failed to rename group" : `Failed to create group "${name}"`, {
        description: apiErrorDetail(err),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleAddMember = async (userId: number) => {
    if (!addMemberTarget) return
    try {
      await addPermissionGroupUser(addMemberTarget.id, userId)
      const name = users.find((u) => u.id === userId)?.username ?? `#${userId}`
      toast.success(`User "${name}" added to "${addMemberTarget.name}"`)
      loadData()
    } catch (err) {
      toast.error("Failed to add user to group", { description: apiErrorDetail(err) })
      throw err
    }
  }

  const handleRemoveMember = async () => {
    if (!removeMemberTarget) return
    const { group, user } = removeMemberTarget
    setMutating(true)
    try {
      await removePermissionGroupUser(group.id, user.id)
      toast.success(`User "${user.username}" removed from "${group.name}"`)
      setRemoveMemberTarget(null)
      loadData()
    } catch (err) {
      toast.error("Failed to remove user from group", { description: apiErrorDetail(err) })
    } finally {
      setMutating(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setMutating(true)
    try {
      await deletePermissionGroup(deleteTarget.id)
      toast.success(`Group "${deleteTarget.name}" deleted`)
      setDeleteTarget(null)
      loadData()
    } catch (err) {
      toast.error(`Failed to delete group "${deleteTarget.name}"`, {
        description: apiErrorDetail(err),
      })
    } finally {
      setMutating(false)
    }
  }

  const trimmedName = formName.trim()
  const isValid = trimmedName.length > 0 && trimmedName.toLowerCase() !== editTarget?.name

  const memberCandidates = addMemberTarget
    ? users
        .filter((u) => !addMemberTarget.users.some((m) => m.id === u.id))
        .sort((a, b) => a.username.localeCompare(b.username))
        .map((u) => ({ id: u.id, label: `${u.username} (${u.email})` }))
    : []

  // ?group=<id>, from a group badge on the Users page: scroll to that group and flash it
  const flashGroup = useFlashFocus("group", !loading)

  /** The four group tiles: on Overview they open the Groups tab */
  const groupTiles = (graph: AccessGraph, onOpen: () => void) => {
        const inGroup = new Set(graph.groups.flatMap((g) => g.user_ids))
        const groupOnly = graph.endpoints.filter((e) => e.grants.every((gr) => gr.user_ids.length === 0) && e.grants.some((gr) => gr.group_ids.length))
        return (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="Groups" color="#cba6f7" value={graph.groups.length} caption={`${graph.groups.reduce((a, g) => a + g.user_ids.length, 0)} members in total`} bar={{ value: 1, of: 1 }} onClick={onOpen} />
            <StatTile
              label="Empty groups"
              onClick={onOpen}
              color={graph.groups.some((g) => !g.user_ids.length) ? "#f9e2af" : "#a6e3a1"}
              value={graph.groups.filter((g) => !g.user_ids.length).length}
              caption="no member: their grants reach nobody"
              bar={{ value: graph.groups.filter((g) => !g.user_ids.length).length, of: Math.max(1, graph.groups.length) }}
              hint={<HintTree title="Empty groups" items={graph.groups.filter((g) => !g.user_ids.length).map((g) => ({ label: g.name }))} />}
            />
            <StatTile
              label="Users in no group"
              onClick={onOpen}
              color="#fab387"
              value={graph.users.filter((u) => !inGroup.has(u.id)).length}
              bar={{ value: graph.users.filter((u) => !inGroup.has(u.id)).length, of: Math.max(1, graph.users.length) }}
              caption="rights only direct or superadmin"
              hint={<HintTree title="In no group" items={graph.users.filter((u) => !inGroup.has(u.id)).map((u) => ({ label: u.username, value: u.superadmin ? <span className="font-normal text-muted-foreground">superadmin</span> : undefined }))} />}
            />
            <StatTile
              label="Group-only endpoints"
              onClick={onOpen}
              color="#89b4fa"
              value={groupOnly.length}
              bar={{ value: groupOnly.length, of: Math.max(1, graph.endpoints.length) }}
              caption="reachable only through a group"
              hint={<HintTree title="Group-only endpoints" items={groupOnly.map((e) => ({ label: e.name }))} />}
            />
          </div>
        )
  }
  /** The page header and tabs; the Users tab draws it itself, with its own count and actions */
  const top = (badge: ReactNode, actions: ReactNode) => (
    <>
      {/* min-h: the same height with or without a button, so switching tabs moves nothing */}
      <div className="flex min-h-9 items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Access</h1>
          {badge}
        </div>
        {actions}
      </div>
      <PageTabs tabs={tabs} value={tab} onChange={setTab} label="Access" />
    </>
  )
  const rule = (title: string) => (
    <div className="flex items-center gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="h-px flex-1 bg-border" />
    </div>
  )

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {tab !== "users" &&
        top(
          tab === "groups" && <Badge variant="outline">{groups.length} groups</Badge>,
          isSuperadmin && tab === "groups" && (
            <Button size="sm" className="gap-1.5" onClick={handleCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add Group
            </Button>
          )
        )}

      {tab === "grants" && (graph ? <AccessGrants graph={graph} onChanged={loadAccess} /> : <Skeleton className="h-40" />)}
      {tab === "endpoints" && (graph ? <EndpointsMatrix graph={graph} /> : <Skeleton className="h-40" />)}
      {tab === "zpods" && (graph ? <ZpodsMatrix graph={graph} /> : <Skeleton className="h-40" />)}
      {tab === "check" && (graph ? <CheckAccess graph={graph} /> : <Skeleton className="h-40" />)}

      {tab === "overview" &&
        (graph && activityAt ? (
          <div className="space-y-4">
            {rule("Users")}
            <UserTiles
              rows={users.map((u) => userRow(u, activity.get(u.id), activityAt))}
              allCaption={`${users.length} enabled`}
              onPick={(k) => navigate(`/access?tab=users${k === "all" ? "" : `&filter=${k}`}`)}
            />
            {rule("Groups")}
            {groupTiles(graph, () => setTab("groups"))}
          </div>
        ) : (
          <Skeleton className="h-40" />
        ))}
      {tab === "users" && <UsersTab top={top} />}

      {tab !== "groups" ? null : groups.length === 0 ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-center text-sm text-muted-foreground">No permission groups found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sorted.map((group) => (
            <Card
              key={group.id}
              id={`group-${group.id}`}
              className={cn("transition-shadow duration-500", String(group.id) === flashGroup && FLASH_CARD)}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span className="text-lg font-semibold">{group.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {group.users.length} member{group.users.length !== 1 && "s"}
                    </span>
                  </CardTitle>
                  {isSuperadmin && (
                    <div className="flex items-center gap-1">
                      <IconTooltip label="Add member">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setAddMemberTarget(group)}
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                        </Button>
                      </IconTooltip>
                      <IconTooltip label="Rename">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => handleRename(group)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </IconTooltip>
                      <IconTooltip label="Delete group">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(group)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </IconTooltip>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {graph && (() => {
                  const endpointGrants = graph.endpoints.filter((e) => e.grants.some((gr) => gr.group_ids.includes(group.id)))
                  const zpodGrants = graph.zpods.flatMap((z) => z.grants.filter((gr) => gr.group_ids.includes(group.id)).map((gr) => ({ z, role: gr.permission })))
                  return (
                    <div className="space-y-1.5">
                      <div className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Grants</div>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {endpointGrants.length + zpodGrants.length === 0 && <span className="text-[#f9e2af]">grants nothing yet</span>}
                        {endpointGrants.map((e) => (
                          <Link key={`e${e.id}`} to={`/endpoints/${e.id}?tab=permissions`} className="rounded border border-border px-1.5 py-0.5 hover:border-[#89b4fa]/60">
                            <span className="text-[10px] font-bold text-[#89b4fa]">ENDPOINT</span> {e.name} <span className="text-muted-foreground">· user</span>
                          </Link>
                        ))}
                        {zpodGrants.map(({ z, role }) => (
                          <Link key={`z${z.id}${role}`} to={`/zpods/${z.id}`} className="rounded border border-border px-1.5 py-0.5 hover:border-[#94e2d5]/60">
                            <span className="text-[10px] font-bold text-[#94e2d5]">ZPOD</span> {z.name} <span className="text-muted-foreground">· {role.toLowerCase()}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )
                })()}
                <div className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Members</div>
                <div className="-mt-1.5 flex flex-wrap gap-1.5">
                  {group.users.length === 0 ? (
                    <span className="text-xs text-muted-foreground italic">No members</span>
                  ) : (
                    [...group.users]
                      .sort((a, b) => a.username.localeCompare(b.username))
                      .map((u) => (
                        <Badge key={u.id} variant="secondary" className="gap-1 pr-1 font-normal">
                          <StatHint
                            hint={(() => {
                              const a = activity.get(u.id)
                              const gu = graph?.users.find((x) => x.id === u.id)
                              return (
                                <HintCard
                                  title={u.username}
                                  rows={[
                                    ...(gu?.superadmin ? [{ label: "superadmin", value: "everything", color: "#f9e2af" }] : []),
                                    { label: "status", value: (gu?.status ?? u.status ?? "").toLowerCase() },
                                    { label: "last connection", value: (users.find((x) => x.id === u.id) ?? u).last_connection_date ? formatDateTime((users.find((x) => x.id === u.id) ?? u).last_connection_date!) : "never" },
                                    ...(a ? [{ label: "zPods / quota", value: `${a.zpods} / ${a.quota || "∞"}` }, { label: "deploys 30 d", value: a.deploys_30d }] : []),
                                  ]}
                                />
                              )
                            })()}
                            className="inline-flex items-center gap-1"
                          >
                            <span>{u.username}</span>
                            {graph?.users.find((x) => x.id === u.id)?.superadmin ? (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#cba6f7]" aria-label="superadmin" />
                            ) : !(users.find((x) => x.id === u.id) ?? u).last_connection_date ? (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#f9e2af]" aria-label="never logged in" />
                            ) : null}
                          </StatHint>
                          {isSuperadmin && (
                            <IconTooltip label="Remove from group">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-4 w-4 ml-0.5 text-muted-foreground hover:text-destructive"
                                onClick={() => setRemoveMemberTarget({ group, user: u })}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </IconTooltip>
                          )}
                        </Badge>
                      ))
                  )}
                </div>
                {graph && (() => {
                  const members = group.users.map((u) => activity.get(u.id)).filter(Boolean) as UserActivity[]
                  const memberZpods = new Set(members.flatMap((m) => m.zpod_ids))
                  const profiles = new Map<string, number>()
                  for (const z of graph.zpods) if (memberZpods.has(z.id)) profiles.set(z.profile, (profiles.get(z.profile) ?? 0) + 1)
                  const topProfile = [...profiles].sort((a, b) => b[1] - a[1])[0]
                  return (
                    <div className="border-t pt-2.5 text-xs">
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
                        <span>members' zPods <span className="font-semibold text-foreground">{memberZpods.size}</span></span>
                        <span>
                          footprint{" "}
                          <span className="font-semibold text-[#a6e3a1]">
                            {memberZpods.size ? `${members.reduce((a, m) => a + m.vcpu, 0)} vCPU · ${Math.round(members.reduce((a, m) => a + m.mem_host_mb, 0) / 1024)} GB` : "—"}
                          </span>
                        </span>
                        <span>deploys 30 d <span className="font-semibold text-foreground">{members.reduce((a, m) => a + m.deploys_30d, 0)}</span></span>
                        {topProfile && (
                          <>
                            {" "}
                            · mostly <span className="text-foreground">{topProfile[0]}</span>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })()}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Rename dialog */}
      <Dialog open={editorOpen} onOpenChange={(o) => !saving && setEditorOpen(o)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editTarget ? "Rename Group" : "Add Group"}</DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Choose a new name for "${editTarget.name}".`
                : "Groups let you grant zPod and endpoint permissions to several users at once."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label className="text-xs">Name</Label>
            <Input
              className="text-xs font-mono"
              value={formName}
              placeholder="e.g. team-lab"
              onChange={(e) => setFormName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && isValid && !saving && handleSave()}
            />
            <p className="text-[11px] text-muted-foreground">Names are stored in lowercase.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={!isValid || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editTarget ? "Rename" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PickItemDialog
        open={addMemberTarget != null}
        onOpenChange={(o) => !o && setAddMemberTarget(null)}
        title={`Add member to ${addMemberTarget?.name ?? ""}`}
        description="Members inherit every permission granted to the group."
        label="User"
        itemName="user"
        items={memberCandidates}
        onConfirm={handleAddMember}
      />

      <ConfirmationDialog
        open={removeMemberTarget != null}
        onOpenChange={(o) => !o && setRemoveMemberTarget(null)}
        title="Remove Member"
        description={
          <>
            Remove <span className="font-semibold">{removeMemberTarget?.user.username}</span> from{" "}
            <span className="font-semibold">{removeMemberTarget?.group.name}</span>? They lose every
            permission granted through this group.
            {graph && removeMemberTarget && <ImpactList items={impact(graph, removeMemberTarget.group.id, removeMemberTarget.user.id)} />}
          </>
        }
        onConfirm={handleRemoveMember}
        loading={mutating}
        confirmText="Remove"
        destructive
      />

      <ConfirmationDialog
        open={deleteTarget != null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Group"
        description={
          <>
            Are you sure you want to delete{" "}
            <span className="font-semibold">{deleteTarget?.name}</span>? Its members lose every
            permission granted through it. This action cannot be undone.
            {graph && deleteTarget && <ImpactList items={impact(graph, deleteTarget.id)} />}
          </>
        }
        onConfirm={handleDelete}
        loading={mutating}
        confirmText="Delete"
        destructive
        icon={<Trash2 className="h-4 w-4" />}
      />
    </div>
  )
}

/** /groups and /users (old links, ?group=N, ?user=N) open that tab of the Access page */
export function AccessRedirect({ tab }: { tab: "users" | "groups" }) {
  const [params] = useSearchParams()
  const q = new URLSearchParams(params)
  q.set("tab", tab)
  return <Navigate to={`/access?${q.toString()}`} replace />
}
