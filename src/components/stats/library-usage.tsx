import { Fragment, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, Loader2 } from "lucide-react"
import type { LibraryComponentUsage, StatsLibrary, StatsRange } from "@/types"
import { useApi } from "@/hooks/use-api"
import { useAuthStore } from "@/stores/auth-store"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSort } from "@/hooks/use-sort"
import { SortableHead } from "@/components/sortable-head"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { parseUtc, formatGb } from "@/lib/stats"
import { formatDateTime } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { StatHint } from "@/components/stats/stat-hint"
import { HintTree } from "@/components/tree-trunk"
import { apiErrorDetail, cn } from "@/lib/utils"

const RANGE_WORDS: Record<StatsRange, string> = {
  "24h": "the last 24 hours",
  "7d": "the last 7 days",
  "30d": "the last 30 days",
  "90d": "the last 90 days",
  "12m": "the last 12 months",
  all: "all time",
}

const TOP = 10

const gb = formatGb

/** "3h ago", "12d ago", "never"; measured from the answer's end, so rendering stays pure */
function ago(ts: string | null, now: string): string {
  if (!ts) return "never"
  const s = Math.max(0, (parseUtc(now).getTime() - parseUtc(ts).getTime()) / 1000)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`
  return `${Math.round(s / (86400 * 30))}mo ago`
}

// --- Reclaiming space: which downloaded components can go, in priority order ---

type Group = 1 | 2 | 3 | "in-use"

interface Row extends Omit<LibraryComponentUsage, "profiles"> {
  profiles: string[]
  group: Group
  /** Position in the reclaim order, the default sort */
  priority: number
}

const GROUP: Record<string, { label: string; hint: string; className: string }> = {
  1: {
    label: "1 · rarely deployed",
    hint: "In no profile and deployed 2 times or fewer in 30 days: delete first. Disabling deletes its file; enabling it again downloads it back.",
    className: "border-[#a6e3a1]/50 text-[#a6e3a1]",
  },
  2: {
    label: "2 · no profile",
    hint: "In no profile, but deployed more than twice in 30 days (day-2 adds count): delete next.",
    className: "border-[#f9e2af]/50 text-[#f9e2af]",
  },
  3: { label: "3 · in a profile", hint: "A profile deploys it: kept, shown for reference. Disabling it would break that profile.", className: "border-border text-muted-foreground" },
  "in-use": { label: "in use", hint: "Held by a zPod that still exists: kept.", className: "border-[#89b4fa]/50 text-[#89b4fa]" },
}
const GROUP_HEAD: Record<string, { title: string; sub: string; color: string }> = {
  1: { title: "Reclaim first", sub: "in no profile, 2 deploys or fewer in 30 days", color: "#a6e3a1" },
  2: { title: "Day-2 components", sub: "in no profile, but added to zPods after deploy", color: "#f9e2af" },
  3: { title: "In a profile", sub: "kept", color: "#7f849c" },
  "in-use": { title: "In use", sub: "held by a zPod", color: "#89b4fa" },
}
const ORDER: Record<string, number> = { 1: 0, 2: 1, 3: 2, "in-use": 3 }

/**
 * The downloaded components in reclaim priority: 1 in no profile and rarely deployed (2 deploys
 * or fewer in 30 days), 2 in no profile, 3 in a profile (kept); within a group, fewest deploys
 * then largest first. A superadmin disables a selection of groups 1 and 2, which deletes their files.
 */
export function ComponentUsage({ library, onChanged }: { library: StatsLibrary; onChanged?: () => void }) {
  const { disableComponent, fetchComponents } = useApi()
  const superadmin = !!useAuthStore((st) => st.user?.superadmin)
  const [ids, setIds] = useState<Map<string, number>>(new Map())
  const [view, setView] = useState<"priority" | "all">("priority")
  const [showAll, setShowAll] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState<Set<string>>(new Set())

  useEffect(() => {
    let cancelled = false
    // Disabling goes by component id; the stats only carry the uid
    if (superadmin)
      fetchComponents()
        .then((cs) => !cancelled && setIds(new Map(cs.map((c) => [c.component_uid, c.id]))))
        .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [fetchComponents, superadmin])

  const rows: Row[] = useMemo(() => {
    const usage = (library.usage ?? []).filter((c) => !gone.has(c.component_uid))
    return usage
      .map((c) => {
        const prof = c.profiles ?? []
        // older APIs: no group, derived the same way from what they send
        const group: Group =
          c.reclaim_group === null || c.in_use > 0 ? "in-use" : (c.reclaim_group ?? (prof.length ? 3 : c.deployed <= 2 ? 1 : 2))
        return { ...c, profiles: prof, group }
      })
      .sort(
        (a, b) =>
          ORDER[a.group] - ORDER[b.group] || (a.deploys_30d ?? a.deployed) - (b.deploys_30d ?? b.deployed) || (b.size_gb ?? 0) - (a.size_gb ?? 0),
      )
      .map((r, priority) => ({ ...r, priority }))
  }, [library, gone])

  const reclaim = rows.filter((r) => r.group === 1 || r.group === 2)
  const first = rows.filter((r) => r.group === 1)
  const reclaimGb = reclaim.reduce((a, r) => a + (r.size_gb ?? 0), 0)
  const firstGb = first.reduce((a, r) => a + (r.size_gb ?? 0), 0)
  const shownRows = view === "priority" ? rows.filter((r) => r.group !== "in-use") : rows
  const { sorted, sort, toggleSort } = useSort(shownRows, "priority", "asc")
  const shown = showAll ? sorted : sorted.slice(0, TOP)
  const selectable = (r: Row) => superadmin && (r.group === 1 || r.group === 2) && ids.has(r.component_uid)
  const pickedRows = rows.filter((r) => picked.has(r.component_uid) && selectable(r))
  const pickedGb = pickedRows.reduce((a, r) => a + (r.size_gb ?? 0), 0)
  const toggle = (uid: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(uid)) n.delete(uid)
      else n.add(uid)
      return n
    })

  const run = async () => {
    setBusy(true)
    const done: string[] = []
    const failed: { uid: string; why?: string }[] = []
    // One at a time; a refusal (409: a profile or a zPod uses it, the page was stale) is reported
    // with its reason and the rest carry on. Never forced from here.
    for (const r of pickedRows) {
      try {
        await disableComponent(ids.get(r.component_uid)!)
        done.push(r.component_uid)
      } catch (err) {
        failed.push({ uid: r.component_uid, why: apiErrorDetail(err) })
      }
    }
    setBusy(false)
    setConfirm(false)
    setPicked(new Set())
    setGone((g) => new Set([...g, ...done]))
    if (done.length) toast.success(`Disabled ${done.length} component${done.length === 1 ? "" : "s"}, their files deleted`, { description: "The storage figures catch up within a minute." })
    for (const f of failed) toast.error(`Not disabled: ${f.uid}`, { description: f.why })
    onChanged?.()
  }

  if (!library.usage) return null
  // Without the profiles every unused component would look reclaimable: never guess
  if (library.usage.some((c) => c.profiles === undefined))
    return (
      <p className="flex items-center gap-1.5 text-sm text-[#f9e2af]">
        <AlertTriangle className="h-4 w-4" />
        This zpodapi does not say which profiles use each component, so nothing is offered for reclaiming.
      </p>
    )
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Components shown" className="inline-flex rounded-lg bg-[#1e1e2e] p-1">
        {(
          [
            ["priority", "Reclaim priority"],
            ["all", "All components"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={cn("rounded-md px-3 py-1.5 text-[13px]", view === v ? "bg-[#45475a] font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {shownRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{view === "priority" ? "Nothing to reclaim: every component is in use." : "No component downloaded."}</p>
      ) : (
        <>
          {/* fixed layout: the column widths stay put whichever rows a sort brings up */}
          <Table className="w-full table-fixed text-[13px] [&_td]:py-2.5">
            <TableHeader>
              <TableRow className="[&_th]:text-xs [&_th]:font-medium">
                {superadmin && <TableHead className="w-8" />}
                <TableHead>Component</TableHead>
                <SortableHead label="Size" sortKey="size_gb" sort={sort} onToggle={toggleSort} className="w-20 text-right" />
                <SortableHead label="Deploys (30 d)" sortKey="deploys_30d" sort={sort} onToggle={toggleSort} className="hidden w-28 text-right sm:table-cell" />
                <SortableHead label="of which day-2 adds" sortKey="day2_adds_30d" sort={sort} onToggle={toggleSort} className="hidden w-36 text-right lg:table-cell" />
                <SortableHead label="In use" sortKey="in_use" sort={sort} onToggle={toggleSort} className="w-20 text-right" />
                <SortableHead label="Last used" sortKey="last_used" sort={sort} onToggle={toggleSort} className="w-24 text-right" />
                <TableHead className="hidden w-56 md:table-cell">Profiles</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((c, i) => {
                const header = view === "priority" && sort.key === "priority" && (i === 0 || shown[i - 1].group !== c.group)
                const cols = superadmin ? 8 : 7
                return (
                  <Fragment key={c.component_uid}>
                    {header && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={cols} className="pb-1.5 pt-4">
                          <span className="inline-flex items-center gap-2.5">
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold text-[#1e1e2e]" style={{ backgroundColor: GROUP_HEAD[c.group].color }}>
                              {c.group === "in-use" ? "·" : c.group}
                            </span>
                            <span className="font-semibold">{GROUP_HEAD[c.group].title}</span>
                            <span className="text-xs text-muted-foreground">{GROUP_HEAD[c.group].sub}</span>
                          </span>
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow>
                      {superadmin && (
                        <TableCell className="w-8">
                          {selectable(c) && <Checkbox aria-label={`Select ${c.component_uid}`} checked={picked.has(c.component_uid)} onChange={() => toggle(c.component_uid)} />}
                        </TableCell>
                      )}
                      <TableCell className="truncate">
                        <StatHint hint={<span className="block">{GROUP[c.group].hint}</span>}>
                          <span className="font-mono text-xs">{c.component_uid}</span>
                        </StatHint>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.size_gb == null ? "—" : gb(c.size_gb)}</TableCell>
                      <TableCell className={cn("hidden text-right font-semibold tabular-nums sm:table-cell", c.group === 1 && "text-[#a6e3a1]")}>{c.deploys_30d ?? c.deployed}</TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">{c.day2_adds_30d ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.in_use}</TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        <StatHint hint={c.last_used ? formatDateTime(c.last_used) : "Never added to a zPod"}>{ago(c.last_used, library.end)}</StatHint>
                      </TableCell>
                      <TableCell className="hidden truncate md:table-cell">
                        {c.profiles.length ? (
                          <StatHint hint={<HintTree title="Profiles deploying it" items={c.profiles.map((p) => ({ label: p }))} />}>{c.profiles.join(", ")}</StatHint>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
          {sorted.length > TOP && (
            <button type="button" onClick={() => setShowAll(!showAll)} className="text-xs font-medium text-[#89b4fa] hover:underline">
              {showAll ? `Show the top ${TOP}` : `Show all ${sorted.length}`}
            </button>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <span className="text-[13px] text-muted-foreground">
              {pickedRows.length} selected · {formatGb(pickedGb)} to reclaim
              {superadmin && reclaim.some(selectable) && (
                <button
                  type="button"
                  className="ml-3 text-xs text-[#89b4fa] hover:underline"
                  onClick={() => setPicked(pickedRows.length === first.filter(selectable).length ? new Set() : new Set(first.filter(selectable).map((r) => r.component_uid)))}
                >
                  {pickedRows.length === first.filter(selectable).length && pickedRows.length ? "clear" : `select group 1 (${formatGb(firstGb)})`}
                </button>
              )}
            </span>
            {superadmin && (
              <Button size="sm" className="bg-[#a6e3a1] font-semibold text-[#1e1e2e] hover:bg-[#a6e3a1]/90" disabled={!pickedRows.length} onClick={() => setConfirm(true)}>
                Disable selected
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Groups: 1 in no profile and deployed 2 times or fewer in 30 days, 2 in no profile but deployed more (day-2 adds count), 3 in a profile (kept, for reference). Within a group: fewest
            deploys, then largest. Disabling deletes the file; enabling it again downloads it back. {formatGb(reclaimGb)} in no profile, {formatGb(library.reclaimable_gb ?? 0)} not deployed in{" "}
            {RANGE_WORDS[library.range]}.
          </p>
        </>
      )}

      <Dialog open={confirm} onOpenChange={(o) => !busy && setConfirm(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disable {pickedRows.length} component{pickedRows.length === 1 ? "" : "s"}?</DialogTitle>
            <DialogDescription>
              Their files are deleted from the library, freeing {formatGb(pickedGb)}. None is in a profile or held by a zPod. Enabling one later downloads it again.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border p-2 font-mono text-xs">
            {pickedRows.map((r) => (
              <li key={r.component_uid} className="flex justify-between gap-3">
                <span>{r.component_uid}</span>
                <span className="text-muted-foreground">{r.size_gb == null ? "—" : gb(r.size_gb)}</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={run} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Disable and free {formatGb(pickedGb)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
