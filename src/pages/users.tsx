import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { FLASH_ROW, useFlashFocus } from "@/hooks/use-flash-focus"
import { useAuthStore } from "@/stores/auth-store"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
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
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import { SortableHead } from "@/components/sortable-head"
import { IconTooltip } from "@/components/icon-tooltip"
import { toast } from "sonner"
import { Link, useSearchParams } from "react-router"
import {
  Ban,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react"
import { apiErrorDetail, cn, copyToClipboard, formatDateTime } from "@/lib/utils"
import { heatScale } from "@/lib/heat"
import { timeAgo } from "@/lib/zpod-utils"
import type { PermissionGroup, User, UserActivity, UserWithToken } from "@/types"
import { matchesUser, userRow, USER_FILTER_LABELS, USER_FILTERS, type UserFilter } from "@/lib/user-filters"
import { HintCard, StatHint } from "@/components/stats/stat-hint"

// The API refuses to delete the initial superuser
const PROTECTED_USER_ID = 1

const textareaClasses =
  "flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"

async function copyValue(value: string) {
  if (await copyToClipboard(value)) toast.success("Copied to clipboard")
  else toast.error("Failed to copy")
}


const humanAction = (a: string) => a.replace(/\./g, " ")

/** The Access page's Users tab */
export function UsersTab({ top }: { top: (badge: ReactNode, actions: ReactNode) => ReactNode }) {
  const {
    fetchUsersActivity,
    fetchUsers,
    fetchPermissionGroups,
    createUser,
    updateUser,
    deleteUser,
    enableUser,
    disableUser,
    resetUserApiToken,
  } = useApi()
  const currentUser = useAuthStore((s) => s.user)
  const setCurrentUser = useAuthStore((s) => s.setUser)
  const isSuperadmin = currentUser?.superadmin ?? false

  const [users, setUsers] = useState<User[]>([])
  const [groups, setGroups] = useState<PermissionGroup[]>([])
  const [loading, setLoading] = useState(true)
  // ?user=<id>, from an owner link on the zPods page: scroll to that user and flash the row
  const flashUser = useFlashFocus("user", !loading)
  const [showDisabled, setShowDisabled] = useState(false)
  const [activity, setActivity] = useState<Map<number, UserActivity>>(new Map())
  // ?filter=<key>, from a tile on the Access Overview: opens the table filtered
  const [searchParams, setSearchParams] = useSearchParams()
  const [filter, setFilter] = useState<UserFilter>(() => {
    const f = searchParams.get("filter") as UserFilter | null
    return f && USER_FILTERS.includes(f) ? f : "all"
  })
  useEffect(() => {
    if (searchParams.has("filter"))
      setSearchParams(
        (p) => {
          const q = new URLSearchParams(p)
          q.delete("filter")
          return q
        },
        { replace: true }
      )
  }, [searchParams, setSearchParams])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [formQuota, setFormQuota] = useState("")
  const rows = users.map((u) => userRow(u, activity.get(u.id), nowMs))
  const { sorted, sort, toggleSort } = useSort(rows.filter((r) => matchesUser(r, filter)), "username")
  // footprint colour: lighter → heavier across the users listed
  const fpHeat = heatScale(rows.map((r) => (r.a && r.a.zpods ? r.a.vcpu : null)))

  // Create / edit dialog
  const [editorOpen, setEditorOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<User | null>(null)
  const [formUsername, setFormUsername] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formDesc, setFormDesc] = useState("")
  const [formSshKey, setFormSshKey] = useState("")
  const [formSuperadmin, setFormSuperadmin] = useState(false)
  const [saving, setSaving] = useState(false)

  // Token reveal after create / reset
  const [tokenReveal, setTokenReveal] = useState<{ user: UserWithToken; reason: string } | null>(null)

  const [statusTarget, setStatusTarget] = useState<User | null>(null)
  const [resetTarget, setResetTarget] = useState<User | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)
  const [mutating, setMutating] = useState(false)

  const loadActivity = useCallback(() => {
    if (!isSuperadmin) return
    fetchUsersActivity()
      .then((a) => {
        setActivity(new Map(a.map((x) => [x.user_id, x])))
        setNowMs(Date.now())
      })
      .catch(() => {})
  }, [fetchUsersActivity, isSuperadmin])

  const loadData = useCallback(() => {
    fetchUsers(showDisabled).then(setUsers).catch(() => {})
    fetchPermissionGroups().then(setGroups).catch(() => {})
    loadActivity()
  }, [fetchUsers, fetchPermissionGroups, showDisabled, loadActivity])

  useEffect(() => {
    loadActivity()
  }, [loadActivity])

  useEffect(() => {
    Promise.all([
      fetchUsers(showDisabled).then(setUsers),
      fetchPermissionGroups().then(setGroups).catch(() => setGroups([])),
    ])
      .catch(() => toast.error("Failed to fetch users"))
      .finally(() => setLoading(false))
  }, [fetchUsers, fetchPermissionGroups, showDisabled])

  usePolling(loadData)

  const groupsOf = (userId: number) =>
    groups.filter((g) => g.users.some((u) => u.id === userId))

  const handleCreate = () => {
    setEditTarget(null)
    setFormUsername("")
    setFormEmail("")
    setFormDesc("")
    setFormSshKey("")
    setFormSuperadmin(false)
    setEditorOpen(true)
  }

  const handleEdit = (user: User) => {
    setEditTarget(user)
    setFormUsername(user.username)
    setFormEmail(user.email)
    setFormDesc(user.description ?? "")
    setFormSshKey("")
    setFormSuperadmin(user.superadmin)
    setFormQuota(user.max_zpods == null ? "" : String(user.max_zpods))
    setEditorOpen(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      if (editTarget) {
        const updated = await updateUser(editTarget.id, {
          email: formEmail.trim(),
          description: formDesc.trim(),
          // The API never returns the current key, so only send a replacement
          ...(formSshKey.trim() && { ssh_key: formSshKey.trim() }),
          ...(isSuperadmin && editTarget.id !== currentUser?.id && { superadmin: formSuperadmin }),
          ...(isSuperadmin && { max_zpods: formQuota.trim() === "" ? null : Number(formQuota) }),
        })
        if (updated.id === currentUser?.id) setCurrentUser(updated)
        toast.success(`User "${editTarget.username}" updated`)
      } else {
        const created = await createUser({
          username: formUsername.trim(),
          email: formEmail.trim(),
          description: formDesc.trim(),
          ssh_key: formSshKey.trim(),
          superadmin: formSuperadmin,
        })
        toast.success(`User "${created.username}" created`)
        setTokenReveal({ user: created, reason: "created" })
      }
      setEditorOpen(false)
      loadData()
    } catch (err) {
      toast.error(
        editTarget
          ? `Failed to update user "${editTarget.username}"`
          : `Failed to create user "${formUsername.trim()}"`,
        { description: apiErrorDetail(err) }
      )
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async () => {
    if (!statusTarget) return
    const enabling = statusTarget.status !== "ENABLED"
    setMutating(true)
    try {
      await (enabling ? enableUser : disableUser)(statusTarget.id)
      toast.success(`User "${statusTarget.username}" ${enabling ? "enabled" : "disabled"}`)
      setStatusTarget(null)
      loadData()
    } catch (err) {
      toast.error(`Failed to ${enabling ? "enable" : "disable"} user`, {
        description: apiErrorDetail(err),
      })
    } finally {
      setMutating(false)
    }
  }

  const handleResetToken = async () => {
    if (!resetTarget) return
    setMutating(true)
    try {
      const updated = await resetUserApiToken(resetTarget.id)
      setResetTarget(null)
      setTokenReveal({ user: updated, reason: "reset" })
      loadData()
    } catch (err) {
      toast.error("Failed to reset API token", { description: apiErrorDetail(err) })
    } finally {
      setMutating(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setMutating(true)
    try {
      await deleteUser(deleteTarget.id)
      toast.success(`User "${deleteTarget.username}" deleted`)
      setDeleteTarget(null)
      loadData()
    } catch (err) {
      toast.error(`Failed to delete user "${deleteTarget.username}"`, {
        description: apiErrorDetail(err),
      })
    } finally {
      setMutating(false)
    }
  }

  const quotaOk = formQuota.trim() === "" || /^\d+$/.test(formQuota.trim())
  const isValid = formEmail.trim().length > 0 && (editTarget != null || formUsername.trim().length > 0) && quotaOk

  if (loading) {
    return (
      <div className="space-y-6">
        {top(null, null)}
        <Skeleton className="h-96" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {top(
        <Badge variant="outline">{users.length} users</Badge>,
        isSuperadmin && (
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Switch checked={showDisabled} onCheckedChange={setShowDisabled} />
              Show disabled
            </label>
            <Button size="sm" className="gap-1.5" onClick={handleCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add User
            </Button>
          </div>
        )
      )}

      {/* The tiles live on the Overview tab; one opens this tab filtered */}
      {filter !== "all" && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Showing
          <Badge variant="outline" className="border-[#cba6f7]/40 text-[#cba6f7]">{USER_FILTER_LABELS[filter]}</Badge>
          <span className="tabular-nums">{sorted.length} of {rows.length}</span>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setFilter("all")}>
            Show all
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {users.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No users found</p>
          ) : (
            // Tighter rows than the default p-4: a user is one line, two with a description
            <Table className="text-[13px] [&_td]:py-2.5 [&_th]:h-10 [&_th]:text-xs [&_th]:font-medium">
              <TableHeader>
                <TableRow>
                  <SortableHead label="User" sortKey="username" sort={sort} onToggle={toggleSort} />
                  <TableHead className="hidden lg:table-cell">Groups</TableHead>
                  {isSuperadmin && <SortableHead label="zPods / quota" sortKey="zpods_owned" sort={sort} onToggle={toggleSort} className="whitespace-nowrap text-[#cba6f7]" />}
                  {isSuperadmin && <SortableHead label="Footprint" sortKey="footprint_mb" sort={sort} onToggle={toggleSort} className="hidden text-[#cba6f7] lg:table-cell" />}
                  {isSuperadmin && <SortableHead label="Deploys 30 d" sortKey="deploys_30d" sort={sort} onToggle={toggleSort} className="hidden whitespace-nowrap text-[#cba6f7] lg:table-cell" />}
                  <SortableHead label="Last connection" sortKey="last_connection_date" sort={sort} onToggle={toggleSort} className="hidden xl:table-cell" />
                  <TableHead className="w-px whitespace-nowrap text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((user) => {
                  const isSelf = user.id === currentUser?.id
                  const userGroups = groupsOf(user.id)
                  return (
                    // Your own row: a blue edge and a light tint instead of a "You" label
                    <TableRow
                      key={user.id}
                      id={`user-${user.id}`}
                      className={cn(
                        "transition-[background-color,box-shadow] duration-500",
                        isSelf && "bg-[#89b4fa]/[0.06] shadow-[inset_3px_0_0_#89b4fa] hover:bg-[#89b4fa]/10",
                        String(user.id) === flashUser && FLASH_ROW
                      )}
                    >
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{user.username}</span>
                          {isSelf && <span className="sr-only">(you)</span>}
                          {user.superadmin && <span className="rounded-full bg-[#cba6f7] px-1.5 py-px text-[10px] font-bold text-[#1e1e2e]">superadmin</span>}
                          {user.status !== "ENABLED" && <span className="rounded-full bg-[#45475a] px-1.5 py-px text-[10px] font-bold">{user.status.toLowerCase()}</span>}
                          {user.idle_days == null ? (
                            <span className="rounded-full bg-[#f9e2af] px-1.5 py-px text-[10px] font-bold text-[#1e1e2e]">never logged in</span>
                          ) : user.idle_days > 90 ? (
                            <span className="rounded-full bg-[#f9e2af] px-1.5 py-px text-[10px] font-bold text-[#1e1e2e]">inactive 90 d+</span>
                          ) : null}
                        </div>
                        <StatHint hint={user.description || "No description"} className="text-xs text-muted-foreground">
                          {user.email}
                        </StatHint>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {userGroups.length === 0 ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            userGroups.map((g) => (
                              <Link key={g.id} to={`/access?tab=groups&group=${g.id}`}>
                                <span className="rounded border border-border bg-[#1e1e2e] px-1.5 py-0.5 font-mono text-[11px] hover:border-[#89b4fa]/50">{g.name}</span>
                              </Link>
                            ))
                          )}
                        </div>
                      </TableCell>
                      {isSuperadmin && (
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {user.a ? (
                            <StatHint
                              hint={
                                <HintCard
                                  title={`${user.username}'s zPods`}
                                  rows={[
                                    { label: "owned now", value: user.a.zpods },
                                    { label: user.a.quota_own ? "own quota" : user.superadmin ? "superadmin" : "global quota (ff_max_zpods_per_user)", value: user.a.quota === 0 ? "no limit" : user.a.quota },
                                  ]}
                                />
                              }
                            >
                              <Link to={`/zpods?owner=${encodeURIComponent(user.username)}`} className="font-semibold hover:underline" style={{ color: user.at_quota ? "#fab387" : "#a6e3a1" }}>
                                {user.a.zpods} / {user.a.quota === 0 ? "∞" : user.a.quota}
                              </Link>
                              {user.a.quota_own && <span className="ml-1 text-[11px] text-muted-foreground">(override)</span>}
                              {user.a.quota > 0 && (
                                <span className="mt-1 block h-1 w-28 overflow-hidden rounded-full bg-[#45475a]">
                                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (user.a.zpods / user.a.quota) * 100)}%`, backgroundColor: user.at_quota ? "#fab387" : "#a6e3a1" }} />
                                </span>
                              )}
                            </StatHint>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      )}
                      {isSuperadmin && (
                        <TableCell className="hidden whitespace-nowrap font-semibold tabular-nums lg:table-cell" style={{ color: user.a && user.a.zpods ? fpHeat(user.a.vcpu) : undefined }}>
                          {user.a && user.a.zpods ? `${user.a.vcpu} vCPU · ${Math.round(user.a.mem_host_mb / 1024)} GB` : <span className="font-normal text-muted-foreground">—</span>}
                        </TableCell>
                      )}
                      {isSuperadmin && (
                        <TableCell className="hidden tabular-nums lg:table-cell">
                          {user.a && user.a.deploys_30d ? (
                            <StatHint hint={`${user.a.failed_30d} failed`}>
                              {user.a.deploys_30d}{" "}
                              {(() => {
                                const ok = Math.round(((user.a.deploys_30d - user.a.failed_30d) / user.a.deploys_30d) * 100)
                                return <span style={{ color: ok >= 90 ? "#a6e3a1" : ok >= 70 ? "#f9e2af" : "#f38ba8" }}>{ok}%</span>
                              })()}
                            </StatHint>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="hidden xl:table-cell">
                        <StatHint
                          hint={
                            <HintCard
                              title="Activity"
                              rows={[
                                { label: "last connection", value: user.last_connection_date ? formatDateTime(user.last_connection_date) : "never" },
                                { label: "created", value: formatDateTime(user.creation_date) },
                                ...(user.a?.recent ?? []).map((r) => ({ label: `${humanAction(r.action)}${r.target ? ` · ${r.target}` : ""}`, value: formatDateTime(r.at) })),
                              ]}
                            />
                          }
                        >
                          <span style={{ color: user.idle_days == null || user.idle_days > 90 ? "#f9e2af" : undefined }}>
                            {user.last_connection_date ? timeAgo(user.last_connection_date) : "never"}
                          </span>
                        </StatHint>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5 [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-muted-foreground hover:[&_button]:text-foreground">
                          {user.api_token && (
                            <IconTooltip label="Copy API token">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => copyValue(user.api_token!)}
                              >
                                <Copy className="h-3 w-3" />
                              </Button>
                            </IconTooltip>
                          )}
                          {(isSuperadmin || isSelf) && (
                            <IconTooltip label="Edit">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => handleEdit(user)}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                            </IconTooltip>
                          )}
                          {/* Not on oneself: resetting or disabling would lock out the current session */}
                          {isSuperadmin && !isSelf && (
                            <>
                              <IconTooltip label="Reset API token">
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => setResetTarget(user)}
                                >
                                  <KeyRound className="h-3 w-3" />
                                </Button>
                              </IconTooltip>
                              <IconTooltip label={user.status === "ENABLED" ? "Disable" : "Enable"}>
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => setStatusTarget(user)}
                                >
                                  {user.status === "ENABLED" ? (
                                    <Ban className="h-3 w-3" />
                                  ) : (
                                    <CheckCircle2 className="h-3 w-3" />
                                  )}
                                </Button>
                              </IconTooltip>
                              {user.id !== PROTECTED_USER_ID && (
                                <IconTooltip label="Delete">
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-7 w-7 text-destructive hover:text-destructive"
                                    onClick={() => setDeleteTarget(user)}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </IconTooltip>
                              )}
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit dialog */}
      <Dialog open={editorOpen} onOpenChange={(o) => !saving && setEditorOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editTarget ? "Edit User" : "Add User"}</DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Update the profile of "${editTarget.username}".`
                : "Create a new user. An API token is generated automatically."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Username</Label>
              <Input
                className="text-xs font-mono"
                value={formUsername}
                disabled={editTarget != null}
                placeholder="e.g. jdoe"
                onChange={(e) => setFormUsername(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Email</Label>
              <Input
                className="text-xs"
                type="email"
                value={formEmail}
                placeholder="jdoe@example.com"
                onChange={(e) => setFormEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Input
                className="text-xs"
                value={formDesc}
                placeholder="Optional"
                onChange={(e) => setFormDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">SSH public key</Label>
              <textarea
                className={textareaClasses}
                value={formSshKey}
                placeholder={editTarget ? "Leave empty to keep the current key" : "ssh-ed25519 AAAA… (optional)"}
                onChange={(e) => setFormSshKey(e.target.value)}
              />
            </div>
            {isSuperadmin && (
              <label className="flex items-center justify-between gap-2 pt-1">
                <span className="space-y-0.5">
                  <span className="block text-xs font-medium">Superadmin</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {editTarget?.id === currentUser?.id
                      ? "You cannot change your own superadmin status"
                      : "Full access to every resource of this zPodFactory"}
                  </span>
                </span>
                <Switch
                  checked={formSuperadmin}
                  disabled={editTarget?.id === currentUser?.id}
                  onCheckedChange={setFormSuperadmin}
                />
              </label>
            )}
            {isSuperadmin && editTarget && (
              <div className="space-y-1.5">
                <Label className={cn("text-xs", formSuperadmin && "text-muted-foreground")}>Max zPods</Label>
                <Input
                  className="text-xs"
                  type="number"
                  min={0}
                  disabled={formSuperadmin}
                  value={formQuota}
                  placeholder="empty: follows ff_max_zpods_per_user"
                  onChange={(e) => setFormQuota(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  {formSuperadmin
                    ? "Superadmins have no limit. The value is kept and applies again if superadmin is turned off."
                    : "zPods this user may own at once; empty follows the global setting, 0 is no limit."}
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={!isValid || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editTarget ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* API token reveal */}
      <Dialog open={tokenReveal != null} onOpenChange={(o) => !o && setTokenReveal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {tokenReveal?.reason === "created" ? "User created" : "API token reset"}
            </DialogTitle>
            <DialogDescription>
              API token for <span className="font-semibold">{tokenReveal?.user.username}</span>.
              Share it securely: it grants full access to this account.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 py-2">
            <Input readOnly className="text-xs font-mono" value={tokenReveal?.user.api_token ?? ""} />
            <Button
              variant="outline"
              size="icon"
              className="shrink-0"
              onClick={() => tokenReveal && copyValue(tokenReveal.user.api_token)}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setTokenReveal(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={statusTarget != null}
        onOpenChange={(o) => !o && setStatusTarget(null)}
        title={statusTarget?.status === "ENABLED" ? "Disable User" : "Enable User"}
        description={
          statusTarget?.status === "ENABLED" ? (
            <>
              Disable <span className="font-semibold">{statusTarget?.username}</span>? Their API
              token will stop working until the account is enabled again.
            </>
          ) : (
            <>
              Enable <span className="font-semibold">{statusTarget?.username}</span>?
            </>
          )
        }
        onConfirm={handleToggleStatus}
        loading={mutating}
        confirmText={statusTarget?.status === "ENABLED" ? "Disable" : "Enable"}
        destructive={statusTarget?.status === "ENABLED"}
      />

      <ConfirmationDialog
        open={resetTarget != null}
        onOpenChange={(o) => !o && setResetTarget(null)}
        title="Reset API Token"
        description={
          <>
            Generate a new API token for{" "}
            <span className="font-semibold">{resetTarget?.username}</span>? The current token
            stops working immediately.
          </>
        }
        onConfirm={handleResetToken}
        loading={mutating}
        confirmText="Reset"
        destructive
        icon={<KeyRound className="h-4 w-4" />}
      />

      <ConfirmationDialog
        open={deleteTarget != null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete User"
        description={
          <>
            Are you sure you want to delete{" "}
            <span className="font-semibold">{deleteTarget?.username}</span>? zPods they own are
            reassigned to the initial superuser. This action cannot be undone.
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
