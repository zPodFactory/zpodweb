import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { AlertTriangle } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import type { HostHistory, HostStats, StatsRange } from "@/types"
import { useStats } from "@/hooks/use-stats"
import { RangeToggle } from "@/components/stats/range-toggle"
import { TimeLines, type LineSeries } from "@/components/stats/time-lines"
import { parseUtc, loadUsageRange, resolutionLabel, saveUsageRange, USAGE_RANGES, formatGb, gbTick } from "@/lib/stats"
import { StatTile } from "@/components/stats/stat-tile"
import { Meter } from "@/components/stats/meter"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { HintTree } from "@/components/tree-trunk"
import { CopyCommand } from "@/components/copy-command"
import { freeSpaceColor } from "@/lib/heat"
import { formatDateTime, tzOption } from "@/lib/utils"
import type { HostUpdateStatus } from "@/types"
import { Skeleton } from "@/components/ui/skeleton"

const BLUE = "#89b4fa"
const TEAL = "#94e2d5"
const YELLOW = "#f9e2af"
const RED = "#f38ba8"
const MAUVE = "#cba6f7"
const PEACH = "#fab387"

function uptimeText(s: number | null | undefined): string {
  if (s == null) return "—"
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  return d ? `${d}d ${h}h` : `${h}h ${Math.floor((s % 3600) / 60)}m`
}

/** Uptime, pending reboot and upgradable packages, from the appliance's host-status timer */
function uptimeDays(seconds: number | null | undefined) {
  return seconds == null ? "—" : Math.floor(seconds / 86_400)
}

function UpdatesTile({ uptime, st }: { uptime: number | null | undefined; st: HostUpdateStatus | null | undefined }) {
  if (!st)
    return (
      <StatTile
        label="Uptime & packages"
        color="#cdd6f4"
        value={uptimeDays(uptime)}
        unit="days up"
        caption={
          <StatHint hint={<span className="block w-max space-y-1.5"><span className="block">Updates and reboot are reported by the appliance's host-status timer. On the appliance:</span><CopyCommand command="sudo zsh appliance/bootstrap/zpodfactory-stack.sh --host-status" /></span>}>
            updates not reported · how to enable
          </StatHint>
        }
      />
    )
  const pending = st.reboot_required
  const n = st.upgradable.length
  const debian = st.debian ?? []
  const thirdParty = st.upgradable.filter((p) => !debian.includes(p))
  const pendingDays = st.reboot_required_since ? Math.floor((parseUtc(st.generated_at).getTime() - parseUtc(st.reboot_required_since).getTime()) / 86_400_000) : null
  // a reboot waiting more than a week turns the tile amber
  const color = pending && (pendingDays ?? 0) > 7 ? YELLOW : pending ? PEACH : n ? YELLOW : MAUVE
  return (
    <StatTile
      label="Uptime & packages"
      color="#cdd6f4"
      value={uptimeDays(uptime ?? st.uptime_seconds)}
      unit="days up"
      meter={
        <div className="flex flex-wrap items-center gap-1.5">
          {pending && (
            <StatHint className="inline-flex" hint={<HintTree title="Reboot required by" items={st.reboot_packages.map((p) => ({ label: p }))} />}>
              <span className="rounded px-1.5 py-0.5 text-xs font-semibold text-[#1e1e2e]" style={{ backgroundColor: color === YELLOW ? YELLOW : "#f9e2af" }}>
                reboot pending{pendingDays != null ? ` ${pendingDays}d` : ""} · kernel
              </span>
            </StatHint>
          )}
          {n > 0 && <span className="rounded bg-[#45475a] px-1.5 py-0.5 text-xs">{n} upgradable</span>}
          {!pending && !n && <span className="rounded bg-[#a6e3a1] px-1.5 py-0.5 text-xs font-semibold text-[#1e1e2e]">up to date</span>}
        </div>
      }
      hint={
        <HintCard
          title={st.hostname ?? "Host"}
          rows={[
            { label: "kernel running", value: st.kernel_running ?? "—" },
            { label: "kernel installed", value: st.kernel_installed ?? "—", color: st.kernel_installed !== st.kernel_running ? PEACH : undefined },
            { label: "unattended-upgrades", value: st.unattended_upgrades ? "on (security, daily)" : "off" },
            { label: "apt lists updated", value: st.apt_lists_at ? formatDateTime(st.apt_lists_at) : "—" },
            { label: "reported", value: `${uptimeText(st.age_seconds)} ago${st.stale ? " · stale" : ""}` },
          ]}
        />
      }
      caption={
        <span className="space-y-0.5">
          <StatHint
            className="block"
            hint={
              n ? (
                <div className="space-y-1">
                  <div className="font-medium">{n} upgradable · not upgraded automatically</div>
                  {debian.length > 0 && (
                    <div>
                      <div className="text-muted-foreground">Debian ({debian.length})</div>
                      <div className="grid grid-cols-[repeat(3,max-content)] gap-x-4 font-mono text-[11px]">
                        {debian.map((p) => (
                          <span key={p}>{p}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {thirdParty.length > 0 && (
                    <div>
                      <div className="text-muted-foreground">third-party ({thirdParty.length})</div>
                      <div className="grid grid-cols-[repeat(3,max-content)] gap-x-4 font-mono text-[11px]">
                        {thirdParty.map((p) => (
                          <span key={p}>{p}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {st.security.length > 0 && <div className="text-[#f9e2af]">security: {st.security.join(", ")}</div>}
                  <div className="text-[11px] text-muted-foreground">
                    unattended-upgrades last ran {st.unattended_last_run ? formatDateTime(st.unattended_last_run) : "— (no log)"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">Third-party packages (docker, …) stay manual: upgrading docker restarts the stack.</div>
                </div>
              ) : (
                "Nothing to upgrade"
              )
            }
          >
            <span className="block">
              Debian auto-updates {st.unattended_upgrades ? "on" : "off"}
              {st.unattended_last_run ? ` · last run ${new Intl.DateTimeFormat(undefined, { ...tzOption(), hour: "2-digit", minute: "2-digit" }).format(parseUtc(st.unattended_last_run))}` : ""}
              {st.stale && " · report stale"}
            </span>
            {/* still to upgrade; what the auto-updates already installed (a kernel awaiting a reboot) is the reboot badge's */}
            {n > 0 && (
              <span className="block">
                {[debian.length && `${debian.length} Debian`, thirdParty.length && `${thirdParty.length} third-party`].filter(Boolean).join(", ")} to upgrade
              </span>
            )}
          </StatHint>
        </span>
      }
    />
  )
}

/** /stats/host is measured on each call, so it follows the page's own refresh */
const HOST_REFRESH_SECONDS = 5

const gb = formatGb

/** warning under 20% free, critical under 10%, as zcli and the Metrics page */
function freeLevel(freePct: number): "critical" | "warning" | null {
  return freePct < 10 ? "critical" : freePct < 20 ? "warning" : null
}

function Chart({ title, unit, children }: { title: string; unit: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-card p-3">
      <div className="mb-2 flex items-baseline gap-2 text-xs">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground">{unit}</span>
      </div>
      {children}
    </div>
  )
}

/** The server's load over a range, under the live tiles */
function HostHistoryStrip() {
  const { fetchStatsHostHistory } = useApi()
  const [range, setRange] = useState<StatsRange>(loadUsageRange)
  // The history changes every 5 minutes; useStats polls every 60 s
  const { data: h, error } = useStats(fetchStatsHostHistory, range)

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-muted-foreground">History{h ? ` · ${resolutionLabel(h.resolution)}` : ""}</span>
        <div className="h-px flex-1 bg-border" />
        <RangeToggle
          ranges={USAGE_RANGES}
          value={range}
          onChange={(r) => {
            setRange(r)
            saveUsageRange(r)
          }}
        />
      </div>
      {h ? (
        <HostCharts h={h} />
      ) : error ? (
        <p className="text-sm text-muted-foreground">Could not load the history.</p>
      ) : (
        <Skeleton className="h-40 rounded-lg" />
      )}
    </div>
  )
}

function HostCharts({ h }: { h: HostHistory }) {
  const res = h.resolution
  const samples = h.samples
  const last = samples[samples.length - 1]
  // A rollup row is an average: its peak is worth drawing; a 5-minute sample's peak is itself
  const peaks = res !== "5m"
  const cpuSeries: LineSeries[] = [{ key: "avg", label: peaks ? "average" : "CPU", color: BLUE }]
  if (peaks) cpuSeries.push({ key: "max", label: "peak", color: BLUE, faint: true })
  const memSeries: LineSeries[] = [{ key: "used", label: peaks ? "used, average" : "used", color: BLUE }]
  if (peaks) memSeries.push({ key: "max", label: "peak", color: BLUE, faint: true })
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Chart title="CPU" unit="%">
        <TimeLines
          samples={samples}
          resolution={res}
          series={cpuSeries}
          value={(s, k) => (k === "max" ? s.cpu_max_pct : s.cpu_pct)}
          format={(v) => `${Math.round(v)}%`}
          yMax={100}
          height={120}
        />
      </Chart>
      <Chart title="Memory" unit="GB used">
        <TimeLines
          samples={samples}
          resolution={res}
          series={memSeries}
          value={(s, k) => (k === "max" ? s.mem_used_max_gb : s.mem_used_gb)}
          format={formatGb}
          tick={gbTick}
          reference={last ? { value: last.mem_total_gb, label: "total" } : undefined}
          yMax={last ? Math.ceil(last.mem_total_gb) : undefined}
          height={120}
        />
      </Chart>
      <Chart title="Library free" unit="GB">
        <TimeLines
          samples={samples}
          resolution={res}
          series={[{ key: "free", label: "free", color: TEAL }]}
          value={(s) => s.products_free_gb}
          format={formatGb}
          tick={gbTick}
          reference={last ? { value: last.products_total_gb * 0.2, label: "20%" } : undefined}
          height={120}
        />
      </Chart>
    </div>
  )
}

/** The Factory page's at-a-glance block: library free space and the live load of the server running the stack */
export function HostStatsStrip() {
  const { fetchStatsHost } = useApi()
  const [host, setHost] = useState<HostStats | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      setHost(await fetchStatsHost())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [fetchStatsHost])

  useEffect(() => {
    let cancelled = false
    fetchStatsHost()
      .then((h) => !cancelled && setHost(h))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [fetchStatsHost])
  usePolling(load, HOST_REFRESH_SECONDS)

  const header = (
    <div className="flex items-center gap-3">
      <h2 id="host-stats-title" className="text-xs font-semibold uppercase tracking-[0.08em] text-[#a6adc8]">
        This server
      </h2>
      <div className="h-px flex-1 bg-border" />
      <span className="text-xs text-muted-foreground">live · every {HOST_REFRESH_SECONDS} s</span>
    </div>
  )

  if (!host) {
    return (
      <section className="space-y-3" aria-labelledby="host-stats-title">
        {header}
        {failed ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">Could not read the server's figures.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-[104px] rounded-lg" />
            ))}
          </div>
        )}
      </section>
    )
  }

  const products = host.filesystems.find((f) => f.name === "products")
  const system = host.filesystems.find((f) => f.name === "system")
  const level = products ? freeLevel(products.free_pct) : null
  const levelColor = level === "critical" ? RED : YELLOW
  const [l1, l5, l15] = host.load

  return (
    <section className="space-y-3" aria-labelledby="host-stats-title">
      {header}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="CPU"
          color={BLUE}
          value={host.cpu_pct.toFixed(0)}
          unit="%"
          caption={`load ${l1.toFixed(1)} · ${l5.toFixed(1)} · ${l15.toFixed(1)} on ${host.cpus} CPUs`}
          meter={
            <Meter
            value={host.cpu_pct}
            of={100}
            color={BLUE}
            title="CPU used"
            hint={
              <HintCard
                title="CPU"
                rows={[
                  { label: "used", value: `${host.cpu_pct.toFixed(1)}%`, color: BLUE },
                  { label: "load, 1 / 5 / 15 min", value: `${l1.toFixed(2)} / ${l5.toFixed(2)} / ${l15.toFixed(2)}` },
                  { label: "CPUs", value: host.cpus },
                ]}
              />
            }
            showPct={false}
          />
          }
        />
        <StatTile
          label="Memory"
          color="#cdd6f4"
          value={host.memory.used_gb.toFixed(1)}
          unit="GB used"
          caption={`of ${gb(host.memory.total_gb)} · ${host.memory.used_pct.toFixed(0)}% · ${gb(host.memory.available_gb)} available`}
          meter={
            <Meter
            value={host.memory.used_pct}
            of={100}
            color={TEAL}
            title="Memory used"
            hint={
              <HintCard
                title="Memory"
                rows={[
                  { label: `used, ${host.memory.used_pct.toFixed(0)}%`, value: gb(host.memory.used_gb), color: BLUE },
                  { label: "available", value: gb(host.memory.available_gb) },
                  { label: "total", value: gb(host.memory.total_gb) },
                ]}
              />
            }
            showPct={false}
          />
          }
        />
        {products ? (
          <StatTile
            className="h-full"
            label="Library free"
            color={freeSpaceColor(products.free_gb)}
            value={Math.round(products.free_gb)}
            unit="GB"
            action={
              <Link to="/metrics?tab=overview&focus=library-storage" className="text-xs text-[#89b4fa] hover:underline">
                details →
              </Link>
            }
            caption={
              level ? (
                <span className="inline-flex items-center gap-1 font-medium" style={{ color: levelColor }}>
                  <AlertTriangle className="h-3 w-3" />
                  {level} · {products.free_pct.toFixed(0)}% free of {gb(products.total_gb)}
                </span>
              ) : (
                `of ${gb(products.total_gb)} · ${products.free_pct.toFixed(0)}% free${system ? ` · Docker data ${gb(system.free_gb)} free` : ""}`
              )
            }
            meter={
              <Meter
              value={products.free_gb}
              of={products.total_gb}
              showPct={false}
              color={level ? levelColor : freeSpaceColor(products.free_gb)}
              title={`${gb(products.used_gb)} used`}
              hint={
                <HintCard
                  title="Library filesystem"
                  rows={[
                    { label: `free, ${products.free_pct.toFixed(0)}%`, value: gb(products.free_gb) },
                    { label: "used", value: gb(products.used_gb), color: level ? levelColor : TEAL },
                    { label: "total", value: gb(products.total_gb) },
                  ]}
                />
              }
            />
            }
          />
        ) : (
          <StatTile label="Library free" value="—" caption="library filesystem not found" />
        )}
        <UpdatesTile uptime={host.uptime_seconds} st={host.host_status} />
      </div>
      <HostHistoryStrip />
    </section>
  )
}
