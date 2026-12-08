import { useEffect, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Bot, Copy } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { CopyCommand } from "@/components/copy-command"
import { useAuthStore } from "@/stores/auth-store"
import { useTargetStore } from "@/stores/target-store"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { compareVersions } from "@/lib/versions"
import { cn, copyToClipboard, formatDateTime } from "@/lib/utils"
import type { AboutInfo } from "@/types"

const uptime = (s: number | null | undefined) => (s == null ? "—" : `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`)

async function copy(text: string, what: string) {
  if (await copyToClipboard(text)) toast.success(`${what} copied`)
  else toast.error("Could not copy")
}

const KIND_PILL: Record<string, string> = { Added: "#a6e3a1", Fixed: "#89b4fa", Changed: "#f9e2af", Removed: "#f38ba8", Security: "#f38ba8", Breaking: "#f38ba8" }

/** The running version's changelog section: each bullet with its kind (Added, Fixed, …) as a pill */
function Changelog({ text }: { text: string }) {
  const items: { kind: string; text: string; part?: string }[] = []
  let kind = ""
  let part = ""
  for (const raw of text.split("\n")) {
    const l = raw.trim()
    if (!l) continue
    if (l.startsWith("#### ")) kind = l.slice(5).trim()
    else if (l.startsWith("### ")) part = l.slice(4).trim()
    else if (l.startsWith("#")) continue
    else if (l.startsWith("- ") || !items.length) items.push({ kind, part, text: l.replace(/^- /, "") })
    else items[items.length - 1].text += ` ${l}`
  }
  const plain = (t: string) => t.replace(/\*\*/g, "").replace(/`/g, "")
  return (
    <div className="max-h-80 space-y-2 overflow-y-auto text-[13px]">
      {items.map((it, i) => (
        <div key={i} className="flex items-start gap-2.5">
          {it.kind && (
            <span className="mt-0.5 shrink-0 rounded px-1.5 py-px text-[11px] font-semibold text-[#1e1e2e]" style={{ backgroundColor: KIND_PILL[it.kind] ?? "#a6adc8" }}>
              {it.kind}
            </span>
          )}
          <StatHint hint={<span className="block max-w-lg">{plain(it.text)}</span>} className="min-w-0">
            {it.part && <span className="text-muted-foreground">{it.part} · </span>}
            {/* the first sentence; the whole entry on hover */}
            {plain(it.text).split(/(?<=\.)\s/)[0]}
          </StatHint>
        </div>
      ))}
    </div>
  )
}

/** A ruled row: label left, monospace value right */
function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border py-2.5 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      {hint ? (
        <StatHint hint={hint} className="flex items-center gap-2 font-mono text-xs">
          {children}
        </StatHint>
      ) : (
        <span className="flex items-center gap-2 font-mono text-xs">{children}</span>
      )}
    </div>
  )
}

/** Versions, the appliance, what changed, zcli quick start, support info */
function RuntimePanels() {
  const { fetchAbout } = useApi()
  const user = useAuthStore((st) => st.user)
  const target = useTargetStore((st) => st.targets.find((t) => t.id === st.activeTargetId))
  const [about, setAbout] = useState<AboutInfo | null>(null)
  const [installer, setInstaller] = useState<"pip" | "uv">("pip")
  useEffect(() => {
    fetchAbout().then(setAbout).catch(() => {})
  }, [fetchAbout])
  if (!about) return null
  const st = about.host_status
  const webNewer = about.zpodweb_latest && compareVersions(about.zpodweb_latest.version, __APP_VERSION__) > 0
  const versions = [
    { name: "zpodweb", version: __APP_VERSION__, latest: about.zpodweb_latest?.version, newer: webNewer, url: about.zpodweb_latest?.url },
    { name: "zpodapi · engine · zcli", version: about.zpodapi, latest: about.latest?.version, newer: about.update_available, url: about.latest?.url },
    { name: "Prefect", version: about.prefect ?? "—" },
    { name: "PostgreSQL", version: about.postgres?.split(" ")[0] ?? "—" },
  ]
  const tokenMasked = target?.token ? `${target.token.slice(0, 4)}…${target.token.slice(-4)}` : "<token>"
  const install = installer === "uv" ? `uv tool install zpodcli==${about.zpodapi}` : `pip install zpodcli==${about.zpodapi}`
  const factoryAdd = (token: string) => `zcli factory add ${target?.name ?? "zpodfactory"} -s ${target?.url ?? ""} -t ${token}`
  const support = [
    `zPodFactory support info · ${new Date().toISOString()}`,
    ...versions.map((v) => `${v.name}: ${v.version}${v.latest ? ` (latest ${v.latest})` : ""}`),
    `api: ${target?.url ?? "?"}`,
    `user: ${user?.username ?? "?"}${user?.superadmin ? " (superadmin)" : ""}`,
    `uptime: ${uptime(about.uptime_seconds)}`,
    ...(st
      ? [
          `host: ${st.hostname} · kernel ${st.kernel_running} (installed ${st.kernel_installed})`,
          `reboot required: ${st.reboot_required}${st.reboot_required_since ? ` since ${st.reboot_required_since}` : ""}`,
          `upgradable: ${st.upgradable.length} (${st.security.length} security) · stack ${st.stack_version ?? "?"}`,
        ]
      : ["host status: not reported"]),
  ].join("\n")
  const anyNewer = versions.find((v) => v.newer)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold tracking-tight">About</h1>
          <span className="text-sm text-muted-foreground">zPodFactory · nested lab environments on vSphere and Proxmox</span>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => copy(support, "Support info")}>
          <Copy className="h-3.5 w-3.5" />
          Copy support info
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base">Versions</CardTitle>
            {anyNewer && (
              <a href={anyNewer.url ?? undefined} target="_blank" rel="noreferrer" className="rounded-full bg-[#f9e2af] px-2 py-0.5 text-[11px] font-bold text-[#1e1e2e]">
                update available · {anyNewer.latest}
              </a>
            )}
          </CardHeader>
          <CardContent>
            {versions.map((v) => (
              <Row
                key={v.name}
                label={v.name}
                hint={<HintCard title={v.name} rows={[{ label: "running", value: v.version }, ...(v.latest ? [{ label: "latest release", value: v.latest }] : [{ label: "", value: "no release check for this one" }])]} />}
              >
                {v.version}
                {v.newer && ` → ${v.latest}`}
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: v.newer ? "#f9e2af" : "#a6e3a1" }} />
              </Row>
            ))}
            <p className={cn("border-t border-border pt-2.5 text-xs", anyNewer ? "text-[#f9e2af]" : "text-muted-foreground")}>
              {about.latest ? `zpodweb ${__APP_VERSION__} and zpodapi ${about.zpodapi} · checked against GitHub releases by the API` : "Release check unavailable (no access to GitHub from the API)."}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">This instance</CardTitle>
          </CardHeader>
          <CardContent>
            <Row label="API">{target?.url}</Row>
            {target?.url && (
              <Row label="API docs">
                {[
                  ["Swagger UI", "/docs"],
                  ["ReDoc", "/redoc"],
                  ["openapi.json", "/openapi.json"],
                ].map(([text, path]) => (
                  <a key={path} href={target.url.replace(/\/+$/, "") + path} target="_blank" rel="noreferrer" className="text-[#89b4fa] underline-offset-2 hover:underline">
                    {text}
                  </a>
                ))}
              </Row>
            )}
            {st?.hostname && <Row label="Appliance">{st.hostname}</Row>}
            <Row label="Installed">
              {st?.installed_at ? formatDateTime(st.installed_at) : "—"}
              {st?.stack_version && ` · stack ${st.stack_version}`}
            </Row>
            <Row label="Uptime">
              <span style={{ color: st?.reboot_required ? "#f9e2af" : undefined }}>
                {uptime(about.uptime_seconds)}
                {st?.reboot_required &&
                  (user?.superadmin ? (
                    <Link to="/factory" className="hover:underline">
                      {" "}
                      · reboot pending
                    </Link>
                  ) : (
                    " · reboot pending"
                  ))}
              </span>
            </Row>
            {!st && <p className="pt-1 text-xs text-muted-foreground">Install date and updates appear once the appliance reports them (zpodfactory-stack.sh --host-status).</p>}
          </CardContent>
        </Card>
        {about.changelog && (
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">What's new in {about.zpodapi}</CardTitle>
              {about.latest?.url && (
                <a href={about.latest.url} target="_blank" rel="noreferrer" className="text-xs text-[#89b4fa] underline-offset-2 hover:underline">
                  full release notes →
                </a>
              )}
            </CardHeader>
            <CardContent>
              <Changelog text={about.changelog} />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">zcli quick start · for you</CardTitle>
            <div role="tablist" aria-label="Installer" className="flex rounded-lg bg-[#1e1e2e] p-1">
              {(["pip", "uv"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={installer === k}
                  onClick={() => setInstaller(k)}
                  className={cn("rounded-md px-3 py-0.5 font-mono text-xs", installer === k ? "bg-[#45475a] font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {k}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { step: installer === "uv" ? "1 · install the CLI as a uv tool (matches this server)" : "1 · install the CLI (matches this server)", shown: install, copied: install, what: "Install command" },
              { step: "2 · connect it to this factory as you", shown: factoryAdd(tokenMasked), copied: factoryAdd(target?.token ?? "<token>"), what: "Command with your token" },
            ].map((c) => (
              <div key={c.what} className="space-y-1">
                <div className="text-xs text-muted-foreground">{c.step}</div>
                <CopyCommand command={c.shown} copyText={c.copied} what={c.what} fill className="py-2 pl-3 pr-1.5 [&_code]:text-xs" />
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">Pinned to this server's version; URL and your own token pre-filled (token masked on screen, copied in full).</p>
            {/* the skill connects with the zcli factory added above (or the same URL + token), so it sits here; the whole panel is the link, like the link cards below */}
            <a
              href="https://github.com/zPodFactory/zpodcore/blob/main/skills/README.md"
              target="_blank"
              rel="noreferrer"
              className="!mt-3 flex gap-3 rounded-lg bg-[#1e1e2e] px-3 py-2.5 ring-1 ring-[#cba6f7]/20"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#cba6f7]/15 text-[#cba6f7]">
                <Bot className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold text-foreground">AI agent skill</span>
                  <span className="text-xs text-[#89b4fa]">install guide →</span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  Lets an AI agent drive this factory as you, with zcli once it is connected above, or through the API. It asks before anything destructive.
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {["Claude Code", "opencode", "pi", "any agent"].map((h) => (
                    <span key={h} className="rounded bg-[#313244] px-1.5 py-px font-mono text-[11px] text-[#cdd6f4]">
                      {h}
                    </span>
                  ))}
                </span>
              </span>
            </a>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

const vcfLinks = [
  {
    label: "zpod-vcf-deployer",
    url: "https://github.com/zPodFactory/zpod-vcf-deployer",
    description: "Automated VCF deployment scripts for zPods",
  },
  {
    label: "doc-vcf-offlinedepot",
    url: "https://github.com/tsugliani/doc-vcf-offlinedepot",
    description: "Documentation for building VCF offline depot bundles",
  },
]

const links = [
  {
    label: "Official website",
    url: "https://zpodfactory.github.io/",
    description: "Documentation, guides, and project overview",
  },
  {
    label: "zpodcore",
    url: "https://github.com/zPodFactory/zpodcore",
    description: "Core engine, API server, and CLI tool",
  },
  {
    label: "zpodweb",
    url: "https://github.com/zPodFactory/zpodweb",
    description: "This web application",
  },
  {
    label: "User guide",
    url: "https://zpodfactory.github.io/guide/user/",
    description: "Getting started with the CLI and managing zPods",
  },
  {
    label: "Admin guide",
    url: "https://zpodfactory.github.io/guide/admin/",
    description: "Setting up endpoints, libraries, and profiles",
  },
]

export function AboutPage() {
  const groups = [
    { title: "Docs", items: links.filter((l) => !l.url.includes("github.com")) },
    { title: "Source", items: links.filter((l) => l.url.includes("github.com")) },
    { title: "Tools", items: vcfLinks },
  ]
  return (
    <div className="space-y-4">
      <RuntimePanels />
      <Card>
        <CardContent className="grid gap-4 pt-4 md:grid-cols-3">
          {groups.map((g) => (
            <div key={g.title} className="space-y-2">
              <div className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{g.title}</div>
              {g.items.map((link) => (
                <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="block rounded-lg bg-[#1e1e2e] px-3 py-2 ring-1 ring-transparent transition-colors hover:bg-[#11111b] hover:ring-[#89b4fa]/50">
                  <div className="text-[13px] font-semibold text-[#89b4fa]">{link.label}</div>
                  <div className="text-xs text-muted-foreground">{link.description}</div>
                </a>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
