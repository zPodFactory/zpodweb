import { useEffect, useState, type ReactNode } from "react"
import { Info } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { FLASH_CARD, useFlashFocus } from "@/hooks/use-flash-focus"
import { cn, formatDateTime } from "@/lib/utils"
import { StatHint } from "@/components/stats/stat-hint"
import { CopyCommand } from "@/components/copy-command"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { parseUtc } from "@/lib/stats"
import { compareVersions } from "@/lib/versions"
import type { AboutInfo, HostUpdateStatus } from "@/types"

const YELLOW = "#f9e2af"
const PEACH = "#fab387"
const GREEN = "#a6e3a1"
const RED = "#f38ba8"
const EVERY_MS = 5 * 60_000

function Pill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-[#1e1e2e]" style={{ backgroundColor: color }}>
      {children}
    </span>
  )
}

function Box({ title, pill, children }: { title: string; pill?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg bg-[#1e1e2e] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">{title}</span>
        {pill}
      </div>
      {children}
    </div>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-[#313244] pt-1.5 text-[13px] first:border-t-0 first:pt-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right tabular-nums">{children}</span>
    </div>
  )
}

/** measured from when the API answered, so rendering stays pure */
const ago = (iso: string | null | undefined, now: number) => {
  if (!iso) return "—"
  const s = (now - parseUtc(iso).getTime()) / 1000
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

type Source = "security" | "debian" | "third-party"
const SOURCE: Record<Source, { label: string; color: string; rank: number }> = {
  security: { label: "Debian security", color: RED, rank: 0 },
  debian: { label: "Debian", color: YELLOW, rank: 1 },
  "third-party": { label: "third-party", color: "#45475a", rank: 2 },
}

function packages(st: HostUpdateStatus) {
  const debian = new Set(st.debian ?? [])
  const security = new Set(st.security)
  return st.upgradable
    .map((name) => {
      const source: Source = security.has(name) ? "security" : debian.has(name) ? "debian" : "third-party"
      return { name, source, ...st.versions?.[name] }
    })
    .sort((a, b) => SOURCE[a.source].rank - SOURCE[b.source].rank || a.name.localeCompare(b.name))
}

/** The appliance's updates in full: reboot, releases, automatic updates and every upgradable
 *  package with its versions, from the host-status timer and the GitHub release check */
export function FactoryUpdates() {
  const { fetchAbout } = useApi()
  const [about, setAbout] = useState<AboutInfo | null>(null)
  useEffect(() => {
    const load = () => fetchAbout().then(setAbout).catch(() => {})
    load()
    const t = setInterval(load, EVERY_MS)
    return () => clearInterval(t)
  }, [fetchAbout])
  // ?focus=updates (the top bar's factory card): scroll here and flash ~3 s
  const flash = useFlashFocus("focus", !!about)
  if (!about) return null
  const st = about.host_status
  const webNewer = !!about.zpodweb_latest && compareVersions(about.zpodweb_latest.version, __APP_VERSION__) > 0
  const releases = [
    { name: "zPodFactory", running: about.zpodapi, latest: about.latest, newer: about.update_available },
    { name: "zpodweb", running: __APP_VERSION__, latest: about.zpodweb_latest, newer: webNewer },
  ]
  const pkgs = st ? packages(st) : []
  const noVersions = pkgs.length > 0 && !pkgs.some((p) => p.candidate)
  const now = st ? parseUtc(st.generated_at).getTime() + st.age_seconds * 1000 : 0
  const pendingDays = st?.reboot_required_since ? Math.floor((now - parseUtc(st.reboot_required_since).getTime()) / 86_400_000) : null

  return (
    <Card id="focus-updates" className={cn("scroll-mt-20 transition-shadow duration-500", flash === "updates" && FLASH_CARD)}>
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="text-base">Updates</CardTitle>
        <span className="text-xs text-muted-foreground">
          {st ? (
            <>
              {st.hostname} · reported {ago(st.generated_at, now)}
              {st.stale && <span className="text-[#f9e2af]"> · stale (timer stopped?)</span>} · apt lists {ago(st.apt_lists_at, now)}
            </>
          ) : (
            "appliance updates not reported"
          )}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Box
            title="Reboot"
            pill={st ? st.reboot_required ? <Pill color={(pendingDays ?? 0) > 7 ? YELLOW : PEACH}>pending{pendingDays != null ? ` · ${pendingDays}d` : ""}</Pill> : <Pill color={GREEN}>not needed</Pill> : undefined}
          >
            {st ? (
              <>
                <Line label="kernel running">{st.kernel_running ?? "—"}</Line>
                <Line label="kernel installed">
                  <span style={{ color: st.kernel_installed !== st.kernel_running ? PEACH : undefined }}>{st.kernel_installed ?? "—"}</span>
                </Line>
                {st.reboot_required && (
                  <>
                    <Line label="since">{st.reboot_required_since ? formatDateTime(st.reboot_required_since) : "—"}</Line>
                    <div className="border-t border-[#313244] pt-1.5 text-[13px]">
                      <div className="text-muted-foreground">required by</div>
                      <ul className="mt-0.5 space-y-0.5 font-mono text-[11px]">
                        {st.reboot_packages.map((p) => (
                          <li key={p} className="truncate">{p}</li>
                        ))}
                      </ul>
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Install the reporting timer on the appliance: <span className="font-mono">sudo zsh zpodfactory-stack.sh --host-status</span>
              </p>
            )}
          </Box>
          <Box title="Releases" pill={releases.some((r) => r.newer) ? <Pill color={YELLOW}>update available</Pill> : about.latest ? <Pill color={GREEN}>up to date</Pill> : undefined}>
            {releases.map((r) => (
              <Line key={r.name} label={r.name}>
                {r.running}
                {r.newer && r.latest ? (
                  <>
                    {" → "}
                    {r.latest.url ? (
                      <a href={r.latest.url} target="_blank" rel="noreferrer" className="font-medium text-[#f9e2af] hover:underline">
                        {r.latest.version}
                      </a>
                    ) : (
                      <span className="font-medium text-[#f9e2af]">{r.latest.version}</span>
                    )}
                  </>
                ) : null}
              </Line>
            ))}
            <p className="border-t border-[#313244] pt-1.5 text-xs text-muted-foreground">
              {about.latest ? `GitHub releases, checked by the API every 6 h${about.latest.published_at ? ` · latest ${formatDateTime(about.latest.published_at)}` : ""}` : "Release check unavailable (no access to GitHub from the API)."}
            </p>
          </Box>
          <Box title="Automatic updates" pill={st ? <Pill color={st.unattended_upgrades ? GREEN : YELLOW}>{st.unattended_upgrades ? "on" : "off"}</Pill> : undefined}>
            {st ? (
              <>
                <Line label="unattended-upgrades">{st.unattended_upgrades ? "Debian security, daily" : "off"}</Line>
                <Line label="last run">{st.unattended_last_run ? formatDateTime(st.unattended_last_run) : "— (no log)"}</Line>
                <Line label="apt lists updated">{st.apt_lists_at ? formatDateTime(st.apt_lists_at) : "—"}</Line>
                <Line label="stack">{st.stack_version ?? "—"}</Line>
                <Line label="installed">{st.installed_at ? formatDateTime(st.installed_at) : "—"}</Line>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Not reported.</p>
            )}
          </Box>
        </div>

        {st && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                Upgradable packages <span className="font-normal text-muted-foreground">{pkgs.length}</span>
                {noVersions && (
                  <StatHint
                    className="inline-flex text-[#89b4fa] hover:text-[#b4befe]"
                    hint={
                      <span className="block w-max space-y-1.5">
                        <span className="block">Versions appear once the appliance runs the newer reporting timer. On the appliance:</span>
                        <CopyCommand command="sudo zsh appliance/bootstrap/zpodfactory-stack.sh --host-status" />
                      </span>
                    }
                  >
                    <Info className="h-3.5 w-3.5" aria-label="Why no versions" />
                  </StatHint>
                )}
              </span>
              <span className="text-xs text-muted-foreground">third-party packages stay manual: upgrading docker restarts the stack</span>
            </div>
            {pkgs.length ? (
              <div className="overflow-x-auto rounded-lg bg-[#1e1e2e]">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Package</th>
                      <th className="px-3 py-2 font-medium">Source</th>
                      <th className="px-3 py-2 font-medium">Installed</th>
                      <th className="px-3 py-2 font-medium">Available</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pkgs.map((p) => (
                      <tr key={p.name} className="border-t border-[#313244]">
                        <td className="px-3 py-1.5 font-mono text-xs">{p.name}</td>
                        <td className="px-3 py-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SOURCE[p.source].color }} />
                            {SOURCE[p.source].label}
                            {p.suite && <span className="text-muted-foreground">· {p.suite}</span>}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 font-mono text-xs text-muted-foreground">{p.installed ?? "—"}</td>
                        <td className="px-3 py-1.5 font-mono text-xs">{p.candidate ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Nothing to upgrade.</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
