import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router"
import { useAuthStore } from "@/stores/auth-store"
import { useTargetStore } from "@/stores/target-store"
import { usePreferencesStore, type LandingPage, type RangeDefault, type ZpodsView } from "@/stores/preferences-store"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { isInProgressStatus } from "@/lib/status-colors"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { IconTooltip } from "@/components/icon-tooltip"
import { StatHint } from "@/components/stats/stat-hint"
import { compareVersions } from "@/lib/versions"
import { UploadIndicator } from "@/components/layout/upload-indicator"
import { LogOut, ChevronDown, Settings2, Server, Search } from "lucide-react"
import { cn, formatDateTime } from "@/lib/utils"
import type { AboutInfo, Zpod } from "@/types"

const INTERVAL_OPTIONS = [
  { label: "Off", value: 0 },
  { label: "2s", value: 2 },
  { label: "5s", value: 5 },
  { label: "15s", value: 15 },
  { label: "30s", value: 30 },
]

function ZpodStats() {
  const navigate = useNavigate()
  const { fetchZpods } = useApi()
  const [zpods, setZpods] = useState<Zpod[]>([])

  const load = useCallback(() => {
    fetchZpods().then(setZpods).catch(() => {})
  }, [fetchZpods])

  useEffect(() => { load() }, [load])
  usePolling(load)

  const active = zpods.filter((z) => z.status === "ACTIVE").length
  const inProgress = zpods.filter((z) => isInProgressStatus(z.status)).length
  const failed = zpods.filter((z) => z.status.endsWith("_FAILED")).length

  if (zpods.length === 0) return null

  return (
    <div className="flex items-center gap-2">
      <IconTooltip label="Active zPods">
        <Badge
          variant="outline"
          className="bg-[#a6e3a1]/15 text-[#a6e3a1] border-[#a6e3a1]/30 text-xs cursor-pointer hover:bg-[#a6e3a1]/25 transition-colors"
          onClick={() => navigate("/zpods?status=ACTIVE")}
        >
          {active} Active
        </Badge>
      </IconTooltip>
      {inProgress > 0 && (
        <IconTooltip label="Building / Deleting">
          <Badge
            variant="outline"
            className="bg-[#89b4fa]/15 text-[#89b4fa] border-[#89b4fa]/30 text-xs cursor-pointer hover:bg-[#89b4fa]/25 transition-colors"
            onClick={() => navigate("/zpods?status=BUILDING")}
          >
            {inProgress} In Progress
          </Badge>
        </IconTooltip>
      )}
      {failed > 0 && (
        <IconTooltip label="Deploy / Destroy failed">
          <Badge
            variant="outline"
            className="bg-[#f38ba8]/15 text-[#f38ba8] border-[#f38ba8]/30 text-xs cursor-pointer hover:bg-[#f38ba8]/25 transition-colors"
            onClick={() => navigate("/zpods?status=FAILED")}
          >
            {failed} Failed
          </Badge>
        </IconTooltip>
      )}
    </div>
  )
}

const ABOUT_EVERY_MS = 5 * 60_000

/** What a superadmin should act on: a pending reboot, upgradable packages, newer releases */
function factoryNotices(a: AboutInfo | null): string[] {
  if (!a) return []
  const st = a.host_status
  const out: string[] = []
  if (st?.reboot_required) out.push(`Reboot pending · kernel ${st.kernel_installed ?? "?"} installed, ${st.kernel_running ?? "?"} running`)
  if (st?.upgradable.length) {
    const names = st.upgradable.slice(0, 8).join(", ") + (st.upgradable.length > 8 ? ", …" : "")
    out.push(`${st.upgradable.length} package(s) upgradable${st.security.length ? `, ${st.security.length} security` : ""}: ${names}`)
  }
  if (st?.stale) out.push("Host status not reported for 2 hours (timer stopped?)")
  if (a.update_available && a.latest) out.push(`zPodFactory ${a.latest.version} available (running ${a.zpodapi})`)
  if (a.zpodweb_latest && compareVersions(a.zpodweb_latest.version, __APP_VERSION__) > 0) out.push(`zpodweb ${a.zpodweb_latest.version} available (running ${__APP_VERSION__})`)
  return out
}

/** The connected factory: green dot, or for superadmins a pulsing yellow one when the appliance
 *  needs attention, with what and why on hover */
function FactoryStatus({ name, url, superadmin }: { name?: string; url?: string; superadmin: boolean }) {
  const { fetchAbout } = useApi()
  const [about, setAbout] = useState<AboutInfo | null>(null)
  useEffect(() => {
    if (!superadmin) return
    const load = () => fetchAbout().then(setAbout).catch(() => {})
    load()
    const t = setInterval(load, ABOUT_EVERY_MS)
    return () => clearInterval(t)
  }, [fetchAbout, superadmin])
  const notices = factoryNotices(about)
  const color = notices.length ? "bg-[#f9e2af]" : "bg-[#a6e3a1]"
  return (
    <StatHint
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
      hint={
        <div className="max-w-80 space-y-1">
          {/* with notices, they are the point: the URL only names a quiet factory */}
          <div className="font-medium text-foreground">{notices.length ? "Needs attention" : (url ?? "No target")}</div>
          {notices.length ? (
            <>
              {notices.map((n) => (
                <div key={n} className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f9e2af]" />
                  <span>{n}</span>
                </div>
              ))}
              <Link to="/factory?focus=updates" className="block pt-0.5 text-[#89b4fa] hover:underline">Details on the Factory page</Link>
            </>
          ) : (
            superadmin && about && <div className="text-muted-foreground">Up to date, no reboot pending</div>
          )}
        </div>
      }
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {notices.length > 0 && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 [animation-duration:2s] ${color}`} />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
      </span>
      <Server className="h-3 w-3" />
      <span>{name ?? "No target"}</span>
    </StatHint>
  )
}

const LANDING_OPTIONS: { value: LandingPage; label: string }[] = [
  { value: "/", label: "Dashboard" },
  { value: "/zpods", label: "zPods" },
  { value: "/metrics", label: "Metrics" },
]
const OWNER_OPTIONS: { value: "all" | "mine"; label: string }[] = [
  { value: "all", label: "Everyone's" },
  { value: "mine", label: "Mine" },
]
const COMPONENTS_SHOW_OPTIONS: { value: "ACTIVE" | "ALL"; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "ALL", label: "All" },
]
const ON_OFF_OPTIONS: { value: boolean; label: string }[] = [
  { value: true, label: "On" },
  { value: false, label: "Off" },
]
const RANGE_OPTIONS: { value: RangeDefault; label: string }[] = [
  { value: "last", label: "Last used" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "12m", label: "12m" },
]
const TIME_STYLE_OPTIONS: { value: "relative" | "absolute"; label: string }[] = [
  { value: "relative", label: "Relative" },
  { value: "absolute", label: "Date and time" },
]
const TIME_ZONE_OPTIONS: { value: "browser" | "utc"; label: string }[] = [
  { value: "browser", label: `Browser (${Intl.DateTimeFormat().resolvedOptions().timeZone})` },
  { value: "utc", label: "UTC" },
]

/** One preference: what it sets and what it changes, and a segmented choice saved on click */
function PrefRow<T extends string | number | boolean>({ title, hint, value, options, onChange }: { title: string; hint: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div>
        <Label className="text-sm font-medium">{title}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div role="radiogroup" aria-label={title} className="inline-flex flex-wrap rounded-lg bg-[#313244]/60 p-1">
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={value === opt.value}
            onClick={() => onChange(opt.value)}
            className={cn("rounded-md px-3 py-1 text-xs", value === opt.value ? "bg-[#45475a] font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const PREF_TABS = [
  { key: "general", label: "General" },
  { key: "pages", label: "Pages" },
  { key: "time", label: "Ranges & time" },
] as const

const ZPODS_VIEW_OPTIONS: { value: ZpodsView; label: string }[] = [
  { value: "table", label: "Table" },
  { value: "list", label: "List" },
]

export function Header() {
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()
  const { targets, activeTargetId, clearActiveTarget } = useTargetStore()
  const prefs = usePreferencesStore()
  const { pollingInterval, setPollingInterval, zpodsView, setZpodsView } = prefs
  const activeTarget = targets.find((t) => t.id === activeTargetId)
  const [prefsOpen, setPrefsOpen] = useState(false)
  const [prefsTab, setPrefsTab] = useState<(typeof PREF_TABS)[number]["key"]>("general")

  function handleLogout() {
    sessionStorage.setItem("zpodweb-manual-disconnect", "1")
    logout()
    clearActiveTarget()
    navigate("/login")
  }

  const initials = user?.username
    ? user.username.slice(0, 2).toUpperCase()
    : "??"

  return (
    <>
      <header className="flex h-14 items-center justify-between border-b bg-background px-4">
        {/* Left: zpod stats */}
        <div className="flex items-center gap-3">
          <ZpodStats />
        </div>

        {/* Right: target badge + user menu */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("zpodweb:search"))}
            className="hidden items-center gap-2 rounded-md border border-[#45475a] px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground md:flex"
          >
            <Search className="h-3.5 w-3.5" />
            Search
            <kbd className="rounded bg-[#313244] px-1 text-[10px]">Ctrl K</kbd>
          </button>
          <FactoryStatus name={activeTarget?.name} url={activeTarget?.url} superadmin={!!user?.superadmin} />

          {user?.superadmin && <UploadIndicator />}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="gap-2">
                <Avatar className="h-7 w-7">
                  <AvatarFallback className="text-xs">{initials}</AvatarFallback>
                </Avatar>
                <span className="hidden sm:inline text-sm">
                  {user?.username}
                </span>
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>
                {user?.username}
                <p className="text-xs font-normal text-muted-foreground">
                  {user?.email}
                </p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setPrefsOpen(true)}>
                <Settings2 className="mr-2 h-4 w-4" />
                Preferences
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Disconnect
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preferences</DialogTitle>
            <DialogDescription>
              How this web UI opens and shows things for you.
            </DialogDescription>
          </DialogHeader>
          <div role="tablist" className="flex gap-1 border-b">
            {PREF_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={prefsTab === t.key}
                onClick={() => setPrefsTab(t.key)}
                className={cn("-mb-px border-b-2 px-3 py-2 text-sm", prefsTab === t.key ? "border-[#cba6f7] font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="min-h-[20rem] divide-y">
            {prefsTab === "general" && (
              <>
                <PrefRow
                  title="Auto-refresh"
                  hint="How often each page reloads its data while it is open. Off: only when you reload."
                  value={pollingInterval}
                  options={INTERVAL_OPTIONS}
                  onChange={setPollingInterval}
                />
                <PrefRow
                  title="Landing page"
                  hint="Where you arrive after connecting, unless a link asked for a page."
                  value={prefs.landingPage}
                  options={LANDING_OPTIONS}
                  onChange={prefs.setLandingPage}
                />
              </>
            )}
            {prefsTab === "pages" && (
              <>
                <PrefRow
                  title="zPods: view"
                  hint="The table, or the list of rich rows with each zPod's components. The page's toggle switches for that visit only."
                  value={zpodsView}
                  options={ZPODS_VIEW_OPTIONS}
                  onChange={setZpodsView}
                />
                <PrefRow
                  title="zPods: owner"
                  hint="Every zPod you can see, or only the ones you own. The Owner filter still changes it for the visit."
                  value={prefs.zpodsOwner}
                  options={OWNER_OPTIONS}
                  onChange={prefs.setZpodsOwner}
                />
                <PrefRow
                  title="Components: shown"
                  hint="Only enabled components, ready to deploy, or the whole library catalog. Picking All or Enabled on the Components page changes it too; a link from Libraries always shows all."
                  value={prefs.componentsShow}
                  options={COMPONENTS_SHOW_OPTIONS}
                  onChange={prefs.setComponentsShow}
                />
                <PrefRow
                  title="Components: group versions"
                  hint="One row per component with its other versions folded under it, or every version on its own row."
                  value={prefs.componentsGrouped}
                  options={ON_OFF_OPTIONS}
                  onChange={prefs.setComponentsGrouped}
                />
              </>
            )}
            {prefsTab === "time" && (
              <>
                <PrefRow
                  title="Dashboard and Metrics range"
                  hint="The period their counts and charts open on. Last used remembers the range you picked there."
                  value={prefs.statsRangeDefault}
                  options={RANGE_OPTIONS}
                  onChange={prefs.setStatsRangeDefault}
                />
                <PrefRow
                  title="Usage range"
                  hint="The period of the vSphere usage charts on a zPod's and an endpoint's Usage tab."
                  value={prefs.usageRangeDefault}
                  options={RANGE_OPTIONS}
                  onChange={prefs.setUsageRangeDefault}
                />
                <PrefRow
                  title="Times"
                  hint={`How a moment reads in lists: relative ("2h ago"), or the full date and time (${formatDateTime(new Date().toISOString())}).`}
                  value={prefs.timeStyle}
                  options={TIME_STYLE_OPTIONS}
                  onChange={prefs.setTimeStyle}
                />
                <PrefRow
                  title="Time zone"
                  hint="For every date, chart axis and daily bucket. UTC lines up with the engine's and vCenter's logs."
                  value={prefs.timeZone}
                  options={TIME_ZONE_OPTIONS}
                  onChange={prefs.setTimeZone}
                />
              </>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">Saved in this browser as you pick.</p>
        </DialogContent>
      </Dialog>
    </>
  )
}
