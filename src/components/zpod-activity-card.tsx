import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Activity, ChevronRight, ExternalLink, Loader2 } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import type { ZpodEvent, ZpodEventStatus } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { isInProgressStatus } from "@/lib/status-colors"
import { formatDuration, parseUtc } from "@/lib/stats"
import { cn, tzOption } from "@/lib/utils"
import { StatHint } from "@/components/stats/stat-hint"
import { usePrefectUi } from "@/lib/prefect"
import { useAuthStore } from "@/stores/auth-store"

// --- Areas: the filter chips, by action prefix ---

const AREAS = [
  { key: "all", label: "All", prefixes: [] },
  { key: "lifecycle", label: "Lifecycle", prefixes: ["zpod."] },
  { key: "components", label: "Components", prefixes: ["component."] },
  { key: "networks", label: "Networks", prefixes: ["network."] },
  { key: "dns", label: "DNS", prefixes: ["dns."] },
  { key: "storage", label: "Storage", prefixes: ["disk.", "storage.", "nfs."] },
  { key: "permissions", label: "Permissions", prefixes: ["permission."] },
] as const
type AreaKey = (typeof AREAS)[number]["key"]

function inArea(action: string, area: AreaKey) {
  const prefixes: readonly string[] = AREAS.find((a) => a.key === area)?.prefixes ?? []
  return !prefixes.length || prefixes.some((p) => action.startsWith(p))
}

/** The run's page in the Prefect UI, for superadmins when one is configured */
function PrefectLink({ url, className }: { url: string | null; className?: string }) {
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Open in Prefect"
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex text-muted-foreground transition-colors hover:text-[#89b4fa]", className)}
    >
      <ExternalLink className="h-3.5 w-3.5" />
    </a>
  )
}

const SYSLOG_SEVERITY: Record<number, string> = { 3: "err", 4: "warning", 5: "notice", 6: "info" }

/** The event as one syslog-style line, as the API's /events/log and zcli write it */
function logLine(e: ZpodEvent, zpodName: string): string {
  const sev = SYSLOG_SEVERITY[e.severity] ?? "info"
  return `${e.started_at.slice(0, 19).replace("T", " ")} ${sev.padEnd(7)} ${e.source.padEnd(6)} ${zpodName} ${e.action.padEnd(19)} ${(e.actor_name || "system").padEnd(9)} ${e.message}`
}

// --- Colors (Catppuccin Mocha) ---

const STATUS_STYLE: Record<ZpodEventStatus, { label: string; className: string }> = {
  RUNNING: { label: "running", className: "text-[#89b4fa]" },
  COMPLETED: { label: "completed", className: "text-[#a6e3a1]" },
  FAILED: { label: "failed", className: "text-[#f38ba8]" },
  // A destroy stopped the run: a warning, not a failure
  CANCELLED: { label: "cancelled", className: "text-[#f9e2af]" },
}

const STEP_COLOR: Record<string, string> = {
  deploy: "#89b4fa",
  postscripts: "#cba6f7",
  config_scripts: "#fab387",
}
const STEP_DEFAULT = "#6c7086"

const SEVERITY_CLASS: Record<string, string> = {
  err: "text-[#f38ba8]",
  error: "text-[#f38ba8]",
  warning: "text-[#f9e2af]",
  notice: "text-[#89b4fa]",
  info: "text-muted-foreground",
}

const POLL_BUSY_SECONDS = 5
/** Rows per load, steps included */
const EVENTS_PAGE = 500

// --- Helpers ---

function seconds(ev: ZpodEvent, now: number) {
  const end = ev.ended_at ? parseUtc(ev.ended_at).getTime() : now
  return (end - parseUtc(ev.started_at).getTime()) / 1000
}

const dayFmt = () => new Intl.DateTimeFormat("en-GB", { ...tzOption(),
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const timeFmt = () => new Intl.DateTimeFormat("en-GB", { ...tzOption(),
  hour: "2-digit",
  minute: "2-digit",
})
const fullFmt = () => new Intl.DateTimeFormat("en-GB", { ...tzOption(),
  dateStyle: "medium",
  timeStyle: "medium",
})

/** Merge fresh rows into the list by id, oldest first */
function merge(list: ZpodEvent[], fresh: ZpodEvent[]) {
  if (!fresh.length) return list
  const byId = new Map(list.map((e) => [e.id, e]))
  for (const e of fresh) byId.set(e.id, e)
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

/** "lab zcore-13.7 (zcore): deploy" -> "zcore-13.7 (zcore)"; steps outside a component -> "zPod setup" */
function stepComponent(step: ZpodEvent, zpodName: string) {
  const name = step.target_name ?? ""
  const head = name.includes(": ") ? name.slice(0, name.lastIndexOf(": ")) : name
  const rest = head.startsWith(`${zpodName} `) ? head.slice(zpodName.length + 1) : head === zpodName ? "" : head
  return rest.trim() || "zPod setup"
}

// --- Gantt of an operation's steps, one row per component ---

function StepsGantt({ op, steps, zpodName, now }: { op: ZpodEvent; steps: ZpodEvent[]; zpodName: string; now: number }) {
  if (!steps.length) return <p className="py-2 text-xs text-muted-foreground">No steps recorded for this operation.</p>
  const t0 = parseUtc(op.started_at).getTime()
  const ends = steps.map((s) => (s.ended_at ? parseUtc(s.ended_at).getTime() : now))
  const total = Math.max(1, (Math.max(op.ended_at ? parseUtc(op.ended_at).getTime() : now, ...ends) - t0) / 1000)
  const rows = new Map<string, ZpodEvent[]>()
  for (const s of steps) {
    const key = stepComponent(s, zpodName)
    rows.set(key, [...(rows.get(key) ?? []), s])
  }
  // A component's prep step is named without its hostname ("esxi-8.0u3i", then "esxi-8.0u3i (esxi11)"):
  // it joins its component's row when only one row matches
  for (const key of [...rows.keys()]) {
    const host = [...rows.keys()].filter((k) => k.startsWith(`${key} (`))
    if (host.length === 1) {
      rows.set(host[0], [...rows.get(key)!, ...rows.get(host[0])!])
      rows.delete(key)
    }
  }
  // a row left with only instant steps draws nothing (several components on one version share an
  // unattributable prep), so it is not shown
  for (const [key, list] of rows) if (list.every((s) => s.status !== "RUNNING" && seconds(s, now) < 1)) rows.delete(key)
  const pct = (sec: number) => `${Math.min(100, Math.max(0, (sec / total) * 100))}%`
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * total)

  return (
    <div className="space-y-1 py-2">
      {[...rows.entries()].map(([component, list]) => {
        const start = Math.min(...list.map((s) => parseUtc(s.started_at).getTime()))
        const end = Math.max(...list.map((s) => (s.ended_at ? parseUtc(s.ended_at).getTime() : now)))
        const stepColor = (s: ZpodEvent) =>
          s.status === "FAILED" ? "#f38ba8" : s.status === "CANCELLED" ? "#f9e2af" : (STEP_COLOR[s.action] ?? STEP_DEFAULT)
        // the whole row opens one card with every step, instant ones included
        // the row zoomed to its own span: one bar with every step, instant ones as a tick, then the
        // steps as its legend
        const span = Math.max(1, (end - start) / 1000)
        const zoom = (sec: number) => `${Math.min(100, Math.max(0, (sec / span) * 100))}%`
        const ordered = [...list].sort((a, b) => parseUtc(a.started_at).getTime() - parseUtc(b.started_at).getTime())
        const card = (
          <div className="w-72">
            <div className="mb-1.5 font-medium text-foreground">
              <span className="font-mono">{component}</span> · {formatDuration(span)}
            </div>
            <div className="relative h-3.5 rounded-sm bg-[#313244]/60">
              {ordered.map((s) => (
                <div
                  key={s.id}
                  className={cn("absolute inset-y-0 min-w-[2px] rounded-sm border-r border-[#11111b]", s.status === "RUNNING" && "status-stripes")}
                  style={{ left: zoom((parseUtc(s.started_at).getTime() - start) / 1000), width: zoom(seconds(s, now)), backgroundColor: stepColor(s) }}
                />
              ))}
            </div>
            <div className="mb-1.5 mt-0.5 flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>0s</span>
              <span>{formatDuration(span)}</span>
            </div>
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-0.5">
              {ordered.map((s) => {
                const from = (parseUtc(s.started_at).getTime() - start) / 1000
                const state = s.status && s.status !== "COMPLETED" ? ` · ${STATUS_STYLE[s.status].label}` : ""
                return (
                  <Fragment key={s.id}>
                    <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: stepColor(s) }} />
                    <span className="text-muted-foreground">
                      {s.action}
                      {state}
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="font-medium text-foreground">{formatDuration(seconds(s, now))}</span>
                      <span className="text-muted-foreground"> · at +{formatDuration(from)}</span>
                    </span>
                  </Fragment>
                )
              })}
            </div>
          </div>
        )
        return (
          <StatHint key={component} hint={card} className="block">
            <div className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-2 rounded-sm text-xs hover:bg-[#313244]/40">
              <span className="truncate font-mono">{component}</span>
              <div className="relative h-3.5 rounded-sm bg-[#313244]/50">
                {list.map((s) => {
                  const from = (parseUtc(s.started_at).getTime() - t0) / 1000
                  const dur = seconds(s, now)
                  // an instant step (prescripts, finalize…) would only draw its dark end border
                  if (dur < 1 && s.status !== "RUNNING") return null
                  return (
                    <div
                      key={s.id}
                      className={cn("absolute inset-y-0 min-w-[2px] rounded-sm border-r-2 border-[#1e1e2e]", s.status === "RUNNING" && "status-stripes")}
                      style={{ left: pct(from), width: pct(dur), backgroundColor: stepColor(s) }}
                    />
                  )
                })}
              </div>
              <span className="text-right font-mono tabular-nums text-muted-foreground">{formatDuration((end - start) / 1000)}</span>
            </div>
          </StatHint>
        )
      })}
      <div className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] gap-2 text-[10px] text-muted-foreground">
        <span />
        <div className="relative h-3">
          {ticks.map((t, i) => (
            <span
              key={i}
              className={cn("absolute font-mono", i === 0 ? "" : i === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2")}
              style={{ left: pct(t) }}
            >
              {formatDuration(t)}
            </span>
          ))}
        </div>
        <span />
      </div>
      <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
        {[
          ["prep / other", STEP_DEFAULT],
          ["deploy", STEP_COLOR.deploy],
          ["postscripts", STEP_COLOR.postscripts],
          ["config_scripts", STEP_COLOR.config_scripts],
        ].map(([label, color]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

function DetailsList({ details }: { details: Record<string, unknown> }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 py-2 font-mono text-xs">
      {Object.entries(details).map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-all">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

// --- The card ---

interface ZpodActivityCardProps {
  zpodId: number
  zpodName: string
  zpodStatus: string
}

/** The zPod's activity log: what people changed and what the engine ran, as a timeline or as log lines */
export function ZpodActivityCard({ zpodId, zpodName, zpodStatus }: ZpodActivityCardProps) {
  const { fetchZpodEvents, fetchZpodEvent } = useApi()
  const superadmin = !!useAuthStore((st) => st.user?.superadmin)
  const prefect = usePrefectUi()
  const runUrl = (id: string | null) => (superadmin ? prefect.run(id) : null)
  const [events, setEvents] = useState<ZpodEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<"timeline" | "log">("timeline")
  const [area, setArea] = useState<AreaKey>("all")
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [now, setNow] = useState(() => Date.now())
  // The API returns the newest rows; "Load older" pages back with before_id until a short page
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const lastId = useRef<number | null>(null)
  const eventsRef = useRef<ZpodEvent[]>([])
  useEffect(() => {
    eventsRef.current = events ?? []
  }, [events])

  const busy = isInProgressStatus(zpodStatus)

  const loadAll = useCallback(async () => {
    try {
      const list = await fetchZpodEvents(zpodId, { limit: EVENTS_PAGE })
      setEvents(list)
      setHasOlder(list.length >= EVENTS_PAGE)
      lastId.current = list.length ? list[list.length - 1].id : null
      setError(null)
    } catch {
      setError("Could not load the activity log")
    }
  }, [fetchZpodEvents, zpodId])

  // Mounted per zPod (keyed by its id), so the first load starts from an empty list
  useEffect(() => {
    let cancelled = false
    fetchZpodEvents(zpodId, { limit: EVENTS_PAGE })
      .then((list) => {
        if (cancelled) return
        setEvents(list)
        setHasOlder(list.length >= EVENTS_PAGE)
        lastId.current = list.length ? list[list.length - 1].id : null
      })
      .catch(() => !cancelled && setError("Could not load the activity log"))
    return () => {
      cancelled = true
    }
  }, [fetchZpodEvents, zpodId])

  // New rows by after_id; a RUNNING operation is re-read with its steps, since after_id only
  // brings rows newer than the last one seen, not updates to older ones
  const refresh = useCallback(async () => {
    if (lastId.current === null) return loadAll()
    try {
      const fresh = await fetchZpodEvents(zpodId, { after_id: lastId.current })
      if (fresh.length) lastId.current = fresh[fresh.length - 1].id
      setEvents((list) => merge(list ?? [], fresh))
      const running = merge(eventsRef.current, fresh).filter((e) => e.kind === "operation" && e.status === "RUNNING")
      if (running.length) {
        const reread = await Promise.all(running.map((op) => fetchZpodEvent(zpodId, op.id)))
        setEvents((list) =>
          merge(
            list ?? [],
            reread.flatMap(({ children, ...op }) => [op, ...children]),
          ),
        )
      }
      setNow(Date.now())
    } catch {
      /* the next poll tries again */
    }
  }, [fetchZpodEvents, fetchZpodEvent, loadAll, zpodId])

  usePolling(refresh, busy ? POLL_BUSY_SECONDS : undefined)

  // The page scrolls, not the card (the app's <main> is the scroller): in the Log view (newest
  // last), new lines follow the page down only when it was already at the bottom
  const rootRef = useRef<HTMLDivElement>(null)
  const atBottom = useRef(false)
  useEffect(() => {
    const scroller = rootRef.current?.closest("main") ?? document.scrollingElement
    if (!scroller) return
    const onScroll = () => {
      atBottom.current = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 48
    }
    onScroll()
    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [])
  // Only a new newest row follows: loading older rows or re-reading a running one does not
  const newestId = events?.length ? events[events.length - 1].id : null
  const seenNewest = useRef<number | null>(null)
  useEffect(() => {
    const grew = seenNewest.current !== null && newestId !== null && newestId > seenNewest.current
    seenNewest.current = newestId
    const scroller = rootRef.current?.closest("main") ?? document.scrollingElement
    if (view === "log" && grew && atBottom.current && scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" })
  }, [newestId, view])

  // The page before the oldest row held, prepended; a short page means nothing older is left
  const loadOlder = async () => {
    const oldest = events?.[0]?.id
    if (oldest === undefined) return
    setLoadingOlder(true)
    try {
      const older = await fetchZpodEvents(zpodId, { before_id: oldest, limit: EVENTS_PAGE })
      setEvents((list) => merge(list ?? [], older))
      setHasOlder(older.length >= EVENTS_PAGE)
    } catch {
      /* the button stays: try again */
    } finally {
      setLoadingOlder(false)
    }
  }
  const loadOlderButton = hasOlder ? (
    <button
      type="button"
      onClick={loadOlder}
      disabled={loadingOlder}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#89b4fa] hover:underline disabled:opacity-60"
    >
      {loadingOlder && <Loader2 className="h-3 w-3 animate-spin" />}
      Load older
    </button>
  ) : null

  const stepsByParent = useMemo(() => {
    const map = new Map<number, ZpodEvent[]>()
    for (const e of events ?? []) {
      if (e.kind !== "step" || e.parent_id === null) continue
      map.set(e.parent_id, [...(map.get(e.parent_id) ?? []), e])
    }
    return map
  }, [events])

  // Newest first, steps folded into their operation
  const rows = useMemo(() => (events ?? []).filter((e) => e.kind !== "step" && inArea(e.action, area)).reverse(), [events, area])

  // The Log view: every row oldest first, as syslog lines written from the same events
  const logEvents = useMemo(() => (events ?? []).filter((e) => inArea(e.action, area)), [events, area])

  const toggle = async (ev: ZpodEvent) => {
    const next = new Set(open)
    if (next.has(ev.id)) next.delete(ev.id)
    else {
      next.add(ev.id)
      // The list holds the latest events only: an older operation's steps may be missing
      if (ev.kind === "operation" && !stepsByParent.has(ev.id)) {
        fetchZpodEvent(zpodId, ev.id)
          .then(({ children }) => setEvents((list) => merge(list ?? [], children)))
          .catch(() => {})
      }
    }
    setOpen(next)
  }

  return (
    <div ref={rootRef}>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4" />
                Activity
                {events && (
                  <Badge variant="outline" className="ml-1">
                    {rows.length}
                  </Badge>
                )}
              </CardTitle>
              <div className="inline-flex overflow-hidden rounded-md border" role="tablist" aria-label="Activity view">
                {(["timeline", "log"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => setView(v)}
                    className={cn(
                      "px-3 py-1 text-xs font-medium transition-colors first:border-r",
                      view === v ? "bg-accent text-foreground shadow-[inset_0_-2px_0_hsl(var(--primary))]" : "text-muted-foreground hover:bg-accent/50",
                    )}
                  >
                    {v === "timeline" ? "Timeline" : "Log"}
                  </button>
                ))}
              </div>
              {busy && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  live
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by area">
              {AREAS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={area === a.key}
                  onClick={() => setArea(a.key)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                    area === a.key ? "border-[#89b4fa]/60 bg-[#89b4fa]/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {error && !events ? (
            <p className="text-sm text-muted-foreground">{error}</p>
          ) : !events ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : view === "log" ? (
            logEvents.length ? (
              <div className="space-y-2">
                {loadOlderButton}
                <pre className="overflow-x-auto rounded-md border bg-[#181825] p-3 font-mono text-xs leading-relaxed">
                  {logEvents.map((e) => (
                    <div key={e.id} className={cn("whitespace-pre", SEVERITY_CLASS[SYSLOG_SEVERITY[e.severity] ?? "info"])}>
                      {logLine(e, zpodName)}
                      {e.kind === "operation" && <PrefectLink url={runUrl(e.flow_run_id)} className="ml-2 align-middle" />}
                    </div>
                  ))}
                </pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing logged{area !== "all" ? " in this area" : ""} yet.</p>
            )
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded{area !== "all" ? " in this area" : ""} yet.</p>
          ) : (
            <div>
              {rows.map((ev, i) => {
                const started = parseUtc(ev.started_at)
                const day = dayFmt().format(started)
                const header = i === 0 || day !== dayFmt().format(parseUtc(rows[i - 1].started_at))
                const steps = stepsByParent.get(ev.id) ?? []
                const expandable = ev.kind === "operation" || (ev.details && Object.keys(ev.details).length > 0)
                const isOpen = open.has(ev.id)
                const status = ev.status ? STATUS_STYLE[ev.status] : null
                return (
                  <Fragment key={ev.id}>
                    {header && (
                      <div className="sticky top-0 z-10 bg-card pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground first:pt-0">
                        {day}
                      </div>
                    )}
                    <div className="border-b border-border/60 last:border-b-0">
                      {/* Every single-line cell is one text line high (h-5) and top-aligned, so the chevron,
                          badge, duration and link sit on the entry's first line, not between its two */}
                      <div className="group flex items-start gap-2 py-2 hover:bg-accent/30">
                        <button
                          type="button"
                          disabled={!expandable}
                          onClick={() => toggle(ev)}
                          aria-expanded={expandable ? isOpen : undefined}
                          className="grid min-w-0 flex-1 grid-cols-[1.25rem_3rem_minmax(0,1fr)] items-start gap-x-2 text-left text-sm sm:grid-cols-[1.25rem_3rem_6rem_minmax(0,1fr)_auto]"
                        >
                          <span className="flex h-5 items-center justify-center">
                            <ChevronRight
                              className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !expandable && "invisible", isOpen && "rotate-90")}
                            />
                          </span>
                          <span className="font-mono text-xs leading-5 text-muted-foreground" data-hint={fullFmt().format(started)}>
                            {timeFmt().format(started)}
                          </span>
                          <span className="hidden h-5 items-center sm:flex">
                            <Badge variant="outline" className={ev.kind === "operation" ? "border-[#89b4fa]/50 text-[#89b4fa]" : "border-[#94e2d5]/50 text-[#94e2d5]"}>
                              {ev.kind}
                            </Badge>
                          </span>
                          <span className="min-w-0">
                            <span
                              className={cn("block leading-5", isOpen ? "whitespace-normal break-words" : "truncate", ev.status === "FAILED" && "text-[#f38ba8]")}
                              data-hint={isOpen ? undefined : ev.message}
                            >
                              {ev.message}
                            </span>
                            <span className="block truncate font-mono text-[11px] leading-4 text-muted-foreground">
                              {/* Phones: no room for the right column, its status and duration lead line 2 */}
                              <span className="sm:hidden">
                                {status && ev.status !== "COMPLETED" && <span className={status.className}>{status.label} · </span>}
                                {ev.kind === "operation" && `${formatDuration(seconds(ev, now))} · `}
                              </span>
                              {ev.action} · {ev.actor_name ?? ev.source}
                              {ev.kind === "operation" && steps.length > 0 && ` · ${steps.length} steps`}
                            </span>
                          </span>
                          <span className="hidden h-5 items-center justify-end gap-2 whitespace-nowrap font-mono text-xs sm:flex">
                            {status && ev.status !== "COMPLETED" && (
                              <span className={cn("inline-flex items-center gap-1", status.className)}>
                                {ev.status === "RUNNING" && <Loader2 className="h-3 w-3 animate-spin" />}
                                {status.label}
                              </span>
                            )}
                            {ev.kind === "operation" && <span className="text-muted-foreground">{formatDuration(seconds(ev, now))}</span>}
                          </span>
                        </button>
                        {/* Always reserved, so the durations line up; with a mouse the link shows on hover or focus */}
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                          {ev.kind === "operation" && (
                            <PrefectLink
                              url={runUrl(ev.flow_run_id)}
                              className="focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                            />
                          )}
                        </span>
                      </div>
                      {isOpen && (
                        <div className="pb-2 pl-[5.25rem] pr-7">
                          {ev.kind === "operation" && <StepsGantt op={ev} steps={steps} zpodName={zpodName} now={now} />}
                          {ev.details && Object.keys(ev.details).length > 0 && <DetailsList details={ev.details} />}
                        </div>
                      )}
                    </div>
                  </Fragment>
                )
              })}
              {loadOlderButton && <div className="pt-3">{loadOlderButton}</div>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
