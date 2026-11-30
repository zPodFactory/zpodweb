import { useCallback, useEffect, useState } from "react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useSort } from "@/hooks/use-sort"
import { FLASH_ROW, useFlashFocus } from "@/hooks/use-flash-focus"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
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
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { IconTooltip } from "@/components/icon-tooltip"
import { ChevronRight, Copy, Eye, EyeOff, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { apiErrorDetail, cn, copyToClipboard, formatDateTime } from "@/lib/utils"
import { Switch } from "@/components/ui/switch"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { SETTING_GROUPS, settingGroup, sshFingerprint, validateSetting, type SettingGroup } from "@/lib/settings"
import { useAuthStore } from "@/stores/auth-store"
import type { KnownSetting, Setting, SettingRetention } from "@/types"

/** A license fully hidden: the key's shape (its groups) without a single character of it */
function maskLicense(value: string): string {
  return value ? value.replace(/[^-]/g, "X") : value
}

const fmtBytes = (b: number) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(1)} GB` : `${Math.round(b / 2 ** 20)} MB`)

/** A key's fingerprint, as ssh-keygen -l shows it */
function Fingerprint({ value }: { value: string }) {
  const [fp, setFp] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    sshFingerprint(value).then((f) => live && setFp(f))
    return () => {
      live = false
    }
  }, [value])
  return fp ? <span className="font-mono text-[11px] text-muted-foreground">{fp}</span> : null
}

/** What a retention setting keeps, and what a new value would drop (superadmins) */
function RetentionImpact({ name, days }: { name: string; days: number | null }) {
  const { fetchSettingsRetention } = useApi()
  const [r, setR] = useState<SettingRetention | null>(null)
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      fetchSettingsRetention(name, days && days > 0 ? days : undefined)
        .then((rows) => live && setR(rows[0] ?? null))
        .catch(() => {})
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [fetchSettingsRetention, name, days])
  if (!r) return null
  return (
    <div className="rounded-md border border-[#313244] p-2.5 text-xs">
      <div className="font-medium">Kept today</div>
      <div className="text-muted-foreground">
        {r.rows.toLocaleString()} rows in {r.tables}, oldest {r.oldest ? formatDateTime(r.oldest) : "—"}, {fmtBytes(r.size_bytes)} on disk
      </div>
      {days === 0 ? (
        <div className="mt-1 text-[#a6e3a1]">0 keeps them forever: nothing is deleted</div>
      ) : r.drops != null ? (
        <div className={cn("mt-1", r.drops ? "text-[#fab387]" : "text-[#a6e3a1]")}>
          {r.drops ? `The next rollup deletes ${r.drops.toLocaleString()} rows older than ${days} days` : `Nothing older than ${days} days: nothing deleted`}
        </div>
      ) : null}
    </div>
  )
}

const GROUP_HINT: Record<SettingGroup, string> = {
  Core: "host, domain, SSH key and the rest",
  Retention: "what is kept, and for how long",
  "Feature flags": "ff_*",
  Licenses: "masked · superadmin reveal",
  Custom: "not built-in settings",
}

export function SettingsPage() {
  const { fetchSettings, createSetting, updateSetting, deleteSetting, fetchSettingsRegistry } = useApi()
  const [known, setKnown] = useState<Map<string, KnownSetting>>(new Map())
  const [search, setSearch] = useState("")
  const [collapsed, setCollapsed] = useState<Set<SettingGroup>>(new Set())
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const { user } = useAuthStore()
  const isSuperadmin = user?.superadmin ?? false
  const [settings, setSettings] = useState<Setting[]>([])
  const [loading, setLoading] = useState(true)
  const { sorted } = useSort(settings, "name")
  // ?setting=<name>, from the Ctrl+K search: scroll to that setting and flash its row
  const flashSetting = useFlashFocus("setting", !loading)
  // its group unfolded and the filter cleared, so the row is there to scroll to (state adjusted
  // during render, once per flash)
  const [shownFlash, setShownFlash] = useState<string | null>(null)
  if (flashSetting && flashSetting !== shownFlash) {
    setShownFlash(flashSetting)
    const g = settingGroup(flashSetting, known.has(flashSetting))
    if (collapsed.has(g)) setCollapsed((prev) => new Set([...prev].filter((x) => x !== g)))
    if (search) setSearch("")
  }

  // Editor dialog state
  const [editorOpen, setEditorOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Setting | null>(null)
  const [formName, setFormName] = useState("")
  const [formDesc, setFormDesc] = useState("")
  const [formValue, setFormValue] = useState("")
  const [saving, setSaving] = useState(false)

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<Setting | null>(null)
  const [deleting, setDeleting] = useState(false)


  const loadSettings = useCallback(() => {
    fetchSettings().then(setSettings).catch(() => {})
  }, [fetchSettings])

  useEffect(() => {
    fetchSettings()
      .then(setSettings)
      .catch(() => toast.error("Failed to fetch settings"))
      .finally(() => setLoading(false))
    fetchSettingsRegistry()
      .then((k) => setKnown(new Map(k.map((x) => [x.name, x]))))
      .catch(() => {})
  }, [fetchSettings, fetchSettingsRegistry])

  const setValue = async (setting: Setting, value: string, what: string) => {
    try {
      await updateSetting(setting.id, { value })
      toast.success(`${setting.name} ${what}`)
      loadSettings()
    } catch (err) {
      toast.error(`Failed to update ${setting.name}`, { description: apiErrorDetail(err) })
    }
  }

  usePolling(loadSettings)

  const handleCreate = () => {
    setEditTarget(null)
    setFormName("")
    setFormDesc("")
    setFormValue("")
    setEditorOpen(true)
  }

  const handleEdit = (setting: Setting) => {
    setEditTarget(setting)
    setFormName(setting.name)
    setFormDesc(setting.description)
    // a secret reads masked: start empty, never save the mask back
    setFormValue(known.get(setting.name)?.type === "secret" ? "" : setting.value)
    setEditorOpen(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      if (editTarget) {
        await updateSetting(editTarget.id, {
          description: formDesc,
          value: formValue,
        })
        toast.success(`Setting "${editTarget.name}" updated`)
      } else {
        await createSetting({
          name: formName.trim(),
          description: formDesc.trim(),
          value: formValue.trim(),
        })
        toast.success(`Setting "${formName.trim()}" created`)
      }
      setEditorOpen(false)
      loadSettings()
    } catch {
      toast.error(
        editTarget
          ? `Failed to update setting "${editTarget.name}"`
          : `Failed to create setting "${formName.trim()}"`
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteSetting(deleteTarget.id)
      toast.success(`Setting "${deleteTarget.name}" deleted`)
      setDeleteTarget(null)
      loadSettings()
    } catch {
      toast.error(`Failed to delete setting "${deleteTarget.name}"`)
    } finally {
      setDeleting(false)
    }
  }

  const editType = editTarget ? known.get(editTarget.name)?.type : undefined
  const formError = validateSetting(editType, formValue)
  const isValid = (editTarget
    ? formValue.trim().length > 0 || editType === "csv"
    : formName.trim().length > 0 && formDesc.trim().length > 0 && formValue.trim().length > 0) && !formError
  const q = search.toLowerCase()
  const shown = sorted.filter((st) => !q || st.name.toLowerCase().includes(q) || st.description.toLowerCase().includes(q) || st.value.toLowerCase().includes(q))
  const groups = SETTING_GROUPS.map((g) => ({ g, items: shown.filter((st) => settingGroup(st.name, known.has(st.name)) === g) })).filter((x) => x.items.length)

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
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <Badge variant="outline">{settings.length} total</Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search name, description, value…" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {isSuperadmin && (
            <Button size="sm" className="gap-1.5" onClick={handleCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add setting
            </Button>
          )}
        </div>
      </div>

      {groups.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">No settings found</CardContent>
        </Card>
      )}
      {groups.map(({ g, items }) => (
        <Card key={g}>
          <button
            type="button"
            className="flex w-full items-baseline gap-2.5 px-4 pb-2 pt-3.5 text-left"
            aria-expanded={!collapsed.has(g)}
            onClick={() =>
              setCollapsed((prev) => {
                const n = new Set(prev)
                if (n.has(g)) n.delete(g)
                else n.add(g)
                return n
              })
            }
          >
            <ChevronRight className={cn("h-3.5 w-3.5 self-center text-muted-foreground transition-transform", !collapsed.has(g) && "rotate-90")} />
            <span className="font-semibold">{g}</span>
            <span className="text-xs text-muted-foreground">{items.length}</span>
            <span className="text-xs text-muted-foreground">{GROUP_HINT[g]}</span>
          </button>
          {!collapsed.has(g) && (
            <CardContent className="px-1 pb-3 pt-0">
              {/* px-1 + the first cell's pl-3: the keys stay under the group title, and a flashed
                  row's edge has room before the text */}
              <Table className="table-fixed text-[13px] [&_td]:px-0 [&_td]:py-3 [&_td]:pr-3 [&_td:first-child]:pl-3 [&_td]:align-middle [&_tr]:border-border">
                <TableBody>
                  {items.map((setting) => {
                    const k = known.get(setting.name)
                    const isLicense = setting.name.startsWith("license_")
                    // a secret reads masked: never compared, never reset from here
                    const modified = k && k.type !== "secret" && k.default != null && setting.value !== k.default
                    const shownValue = isLicense && !revealed.has(setting.id) ? maskLicense(setting.value) : setting.value
                    return (
                      <TableRow key={setting.id} id={`setting-${setting.name}`} className={cn("scroll-mt-20 transition-shadow duration-500", setting.name === flashSetting && FLASH_ROW)}>
                        <TableCell className="w-[28%] truncate font-mono text-xs">
                          <StatHint
                            hint={
                              <HintCard
                                title={<span className="font-mono">{setting.name}</span>}
                                rows={[
                                  { label: "", value: setting.description || "—" },
                                  ...(k ? [{ label: "type", value: k.type }, { label: "default", value: k.default ?? "set at install" }, { label: "used by", value: k.used_by }] : [{ label: "", value: isLicense ? "a license key" : "custom: not read by zPodFactory itself" }]),
                                  { label: "current", value: isLicense ? maskLicense(setting.value) : setting.value || "(empty)" },
                                ]}
                              />
                            }
                          >
                            {setting.name}
                          </StatHint>
                          {modified && (
                            <span className="ml-2 rounded-full bg-[#f9e2af] px-1.5 py-px font-sans text-[10px] font-bold text-[#1e1e2e]">modified</span>
                          )}
                          {!k && !isLicense && (
                            <span className="ml-2 rounded-full bg-[#cba6f7] px-1.5 py-px font-sans text-[10px] font-bold text-[#1e1e2e]">custom</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden w-[30%] text-muted-foreground md:table-cell">{setting.description}</TableCell>
                        <TableCell className="break-all font-mono text-xs">
                          {k?.type === "bool" ? (
                            <span className="inline-flex items-center gap-2">
                              <Switch
                                checked={setting.value === "true"}
                                disabled={!isSuperadmin}
                                onCheckedChange={(on) => setValue(setting, on ? "true" : "false", on ? "on" : "off")}
                                aria-label={setting.name}
                              />
                              <span className="font-sans text-xs text-muted-foreground">{setting.value === "true" ? "on" : "off"}</span>
                            </span>
                          ) : k?.type === "days" ? (
                            isSuperadmin ? (
                              <StatHint hint={<div className="w-80"><RetentionImpact name={setting.name} days={null} /></div>}>
                                <span className="inline-flex items-center gap-2"><span className="inline-block min-w-14 rounded-md border border-border bg-[#1e1e2e] px-2 py-1 text-right">{setting.value}</span><span className="font-sans text-muted-foreground">days{setting.value === "0" ? " · 0 keeps forever" : ""}</span></span>
                              </StatHint>
                            ) : (
                              <span><span className="inline-flex items-center gap-2"><span className="inline-block min-w-14 rounded-md border border-border bg-[#1e1e2e] px-2 py-1 text-right">{setting.value}</span><span className="font-sans text-muted-foreground">days{setting.value === "0" ? " · 0 keeps forever" : ""}</span></span></span>
                            )
                          ) : k?.type === "ssh_key" ? (
                            <span className="space-y-0.5">
                              <span className="block truncate">{setting.value.slice(0, 40)}…</span>
                              <Fingerprint value={setting.value} />
                            </span>
                          ) : (
                            shownValue
                          )}
                        </TableCell>
                        <TableCell className="w-[132px]">
                          <div className="flex items-center justify-end gap-0.5">
                            {isLicense && isSuperadmin && (
                              <IconTooltip label={revealed.has(setting.id) ? "Hide" : "Reveal"}>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground"
                                  aria-label={revealed.has(setting.id) ? "Hide" : "Reveal"}
                                  onClick={() =>
                                    setRevealed((prev) => {
                                      const n = new Set(prev)
                                      if (n.has(setting.id)) n.delete(setting.id)
                                      else n.add(setting.id)
                                      return n
                                    })
                                  }
                                >
                                  {revealed.has(setting.id) ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                </Button>
                              </IconTooltip>
                            )}
                            {(!isLicense || isSuperadmin) && k?.type !== "secret" && (
                              <IconTooltip label="Copy value">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground"
                                  aria-label="Copy value"
                                  onClick={async () => {
                                    const ok = await copyToClipboard(setting.value)
                                    if (ok) toast.success("Copied to clipboard")
                                    else toast.error("Failed to copy")
                                  }}
                                >
                                  <Copy className="h-3 w-3" />
                                </Button>
                              </IconTooltip>
                            )}
                            {isSuperadmin && (
                              <>
                                {modified && (
                                  <IconTooltip label={`Reset to ${k!.default === "" ? "empty" : k!.default}`}>
                                    <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs text-[#f9e2af]" aria-label="Reset to default" onClick={() => setValue(setting, k!.default ?? "", "reset to default")}>
                                      Reset
                                    </Button>
                                  </IconTooltip>
                                )}
                                <IconTooltip label="Edit">
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" aria-label="Edit" onClick={() => handleEdit(setting)}>
                                    <Pencil className="h-3 w-3" />
                                  </Button>
                                </IconTooltip>
                                <IconTooltip label="Delete">
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label="Delete" onClick={() => setDeleteTarget(setting)}>
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </IconTooltip>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          )}
        </Card>
      ))}

      {/* Create / Edit dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editTarget ? "Edit Setting" : "Add Setting"}</DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Update the value or description for "${editTarget.name}".`
                : "Create a new API setting."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Name</Label>
              <Input
                className="text-xs font-mono"
                value={formName}
                disabled={editTarget != null}
                placeholder="e.g. my_setting_name"
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Input
                className="text-xs"
                value={formDesc}
                placeholder="What this setting controls"
                onChange={(e) => setFormDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Value</Label>
              {editType === "bool" ? (
                <div className="flex items-center gap-2">
                  <Switch checked={formValue === "true"} onCheckedChange={(on) => setFormValue(on ? "true" : "false")} />
                  <span className="text-xs text-muted-foreground">{formValue}</span>
                </div>
              ) : editType === "ssh_key" || editType === "csv" ? (
                <textarea
                  className="min-h-[80px] w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
                  value={formValue}
                  onChange={(e) => setFormValue(e.target.value)}
                />
              ) : (
                <Input
                  className="text-xs font-mono"
                  value={formValue}
                  type={editType === "days" || editType === "int" || editType === "percent" ? "number" : "text"}
                  min={0}
                  placeholder="Setting value"
                  onChange={(e) => setFormValue(e.target.value)}
                />
              )}
              {editType === "days" && <p className="text-[11px] text-muted-foreground">Days; 0 keeps them forever.</p>}
              {editType === "ssh_key" && <Fingerprint value={formValue} />}
              {formError && formValue && <p className="text-[11px] text-[#f38ba8]">Expected {formError}</p>}
              {editTarget && editType === "days" && isSuperadmin && !formError && (
                <RetentionImpact name={editTarget.name} days={Number(formValue)} />
              )}
              {editTarget && known.get(editTarget.name) && (
                <p className="text-[11px] text-muted-foreground">
                  Default {known.get(editTarget.name)!.default ?? "set at install"} · read by {known.get(editTarget.name)!.used_by}
                </p>
              )}
            </div>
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

      <ConfirmationDialog
        open={deleteTarget != null}
        onOpenChange={() => setDeleteTarget(null)}
        title="Delete Setting"
        description={<>Are you sure you want to delete{" "}<span className="font-semibold">{deleteTarget?.name}</span>? This action cannot be undone.</>}
        onConfirm={handleDelete}
        loading={deleting}
        confirmText="Delete"
      />
    </div>
  )
}
