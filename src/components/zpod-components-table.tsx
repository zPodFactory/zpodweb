import type { ReactNode } from "react"
import { Copy, ExternalLink, KeyRound, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { IconTooltip } from "@/components/icon-tooltip"
import { StatusBadge } from "@/components/status-badge"
import { cn, copyToClipboard } from "@/lib/utils"
import { componentStyles, extractComponentType, extractComponentVersion, getComponentHex } from "@/lib/component-colors"
import type { ZpodComponentView } from "@/types"

const UI_PORT: Record<string, string> = { "ui-proxmox": ":8006", "ui-proxmox-dm": ":8443", "ui-proxmox-bs": ":8007" }

const ipNum = (ip: string | null) => (ip ? ip.split(".").reduce((a, p) => a * 256 + Number(p), 0) : Number.MAX_SAFE_INTEGER)

const CHIP = "inline-flex items-center gap-1.5 rounded-md border border-[#313244] bg-[#11111b] px-2 py-0.5 text-xs"

async function copy(text: string, what: string) {
  if (await copyToClipboard(text)) toast.success(`${what} copied`)
  else toast.error("Failed to copy")
}

/** A value that copies itself on click: an optional muted label, the value, a copy glyph */
export function CopyChip({ label, value, what, copyText }: { label?: string; value: string; what: string; copyText?: string }) {
  return (
    <button type="button" onClick={() => copy(copyText ?? value, what)} className={cn(CHIP, "font-mono hover:border-[#45475a]")} data-hint={`Copy ${what.toLowerCase()}`}>
      {label && <span className="text-muted-foreground">{label}</span>}
      {value}
      <Copy className="h-3 w-3 text-muted-foreground" />
    </button>
  )
}

/** Every way into a component on one line: ssh, its web UI, the UI user, the Talos API */
function Access({ comp }: { comp: ZpodComponentView }) {
  const chips: ReactNode[] = []
  for (const u of comp.usernames ?? []) {
    if (u.type === "ssh" && u.username && comp.fqdn) chips.push(<CopyChip key={`ssh-${u.username}`} label="ssh" value={`${u.username}@${comp.fqdn}`} copyText={`ssh ${u.username}@${comp.fqdn}`} what="SSH command" />)
  }
  for (const u of comp.usernames ?? []) {
    if (!u.type.startsWith("ui") || !u.username) continue
    if (comp.fqdn) {
      const url = `https://${comp.fqdn}${UI_PORT[u.type] ?? ""}`
      chips.push(
        <a key={`ui-${u.type}`} href={url} target="_blank" rel="noopener noreferrer" className={cn(CHIP, "text-[#89b4fa] hover:border-[#45475a]")} data-hint={url}>
          web UI
          <ExternalLink className="h-3 w-3" />
        </a>,
      )
    }
    chips.push(<CopyChip key={`user-${u.type}`} label="user" value={u.username} what="Username" />)
  }
  if (comp.fqdn && comp.usernames?.some((u) => u.type === "api-talos"))
    chips.push(<CopyChip key="talos" label="talosctl" value={`-n ${comp.fqdn} get version --insecure`} copyText={`talosctl -n ${comp.fqdn} get version --insecure`} what="talosctl command" />)
  return chips.length ? <div className="flex flex-wrap gap-1.5">{chips}</div> : <span className="text-muted-foreground">—</span>
}

/**
 * The zPod's components, one line each: host and fqdn, type chip and version, IP, every access
 * as a copy chip, its status, then the password and remove actions. Sorted by IP.
 */
export function ZpodComponentsTable({
  components,
  password,
  canRemove,
  onRemove,
}: {
  components: ZpodComponentView[]
  password: string | null
  canRemove: boolean
  onRemove: (comp: ZpodComponentView) => void
}) {
  const rows = [...components].sort((a, b) => ipNum(a.ip) - ipNum(b.ip))
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[760px] grid-cols-[minmax(11rem,1.2fr)_minmax(9rem,1fr)_7.5rem_minmax(0,3fr)_auto_auto] text-sm">
        {["Host", "Component", "IP", "Access", "Status", ""].map((h) => (
          <div key={h || "actions"} className="border-b border-[#45475a] pb-2 pr-5 text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
            {h}
          </div>
        ))}
        {rows.map((comp) => {
          const uid = comp.component.component_uid
          const type = extractComponentType(uid)
          const s = componentStyles(getComponentHex(uid))
          // padding, not a column gap: the divider runs unbroken across the row
          const cell = "flex items-center border-b border-[#45475a] py-2 pr-5 last:pr-0"
          return (
            <div key={`${comp.component.id}-${comp.hostname}`} className="contents">
              <div className={cn(cell, "flex min-w-0 items-center gap-2")}>
                <div className="min-w-0 font-mono">
                  <div className="truncate font-semibold">{comp.hostname ?? "—"}</div>
                  {comp.fqdn && <div className="truncate text-[11px] text-muted-foreground">{comp.fqdn}</div>}
                </div>
              </div>
              <div className={cn(cell, "flex items-center gap-1.5")}>
                <span className="rounded border px-1.5 text-[11px] uppercase tracking-wider" style={{ ...s.border, ...s.bg, ...s.text }}>
                  {type}
                </span>
                <span className="text-xs text-muted-foreground">{extractComponentVersion(uid)}</span>
              </div>
              <div className={cn(cell, "font-mono")}>{comp.ip ?? "—"}</div>
              <div className={cn(cell, "min-w-0")}>
                <Access comp={comp} />
              </div>
              <div className={cell}>
                <StatusBadge status={comp.status} />
              </div>
              <div className={cn(cell, "flex items-center justify-end gap-1")}>
                {password && (
                  <IconTooltip label="Copy password">
                    <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => copy(password, "Password")}>
                      <KeyRound className="h-3 w-3" />
                    </Button>
                  </IconTooltip>
                )}
                {canRemove && type !== "zcore" && (
                  <IconTooltip label="Remove component">
                    <Button variant="outline" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onRemove(comp)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </IconTooltip>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
