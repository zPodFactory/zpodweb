import { cn } from "@/lib/utils"
import { Cable, Cpu, Globe, HardDrive, Layers, MemoryStick, Network } from "lucide-react"
import { VlanBadge } from "@/components/vlan-badge"
import { extractComponentType, extractComponentVersion, getComponentHex, componentStyles } from "@/lib/component-colors"
import type { ComponentFull, ProfileItem } from "@/types"
import { HintCard, StatHint } from "@/components/stats/stat-hint"
import { missingReason } from "@/lib/profile-readiness"
import { formatGb } from "@/lib/stats"

/** Trunk-line diagram showing profile components with sizing info; a component a deploy would miss
 *  (unknown, disabled, not downloaded) gets a red dashed box and a badge. Each box has a hover card. */
export function ProfileTrunk({ items, components, sizes }: { items: ProfileItem[]; components?: Map<string, ComponentFull>; sizes?: Map<string, number | null> }) {
  return (
    <div className="py-4 px-2 overflow-x-auto">
      <div className="text-right text-xs text-zinc-400/70 tracking-wide mb-0.5 pr-1">zPod-trunk-segment</div>
      <div className="relative w-full overflow-hidden" style={{ WebkitMaskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)', maskImage: 'linear-gradient(to right, transparent, black 5%, black 95%, transparent)' }}>
        <div className="flex justify-center gap-5 mt-0 flex-wrap">
          {items.map((item, idx) => {
            const hex = getComponentHex(item.component_uid)
            const s = componentStyles(hex)
            const typeLabel = extractComponentType(item.component_uid)
            const version = extractComponentVersion(item.component_uid)
            const hasSpecs = item.vcpu != null || item.vmem != null || item.vnics != null || item.vdisks != null
            // Placement and network overrides (zcli --nested, --portgroup/--ip/--gateway/--dns, --vlan-id)
            const net = item.network
            const placement: { icon: typeof Cpu; label: string; value: string }[] = [
              ...(item.nested != null
                ? [{ icon: Layers, label: "Placement", value: item.nested ? "nested" : "endpoint" }]
                : []),
              ...(net?.portgroup ? [{ icon: Cable, label: "Portgroup", value: net.portgroup }] : []),
              ...(net?.ip ? [{ icon: Globe, label: "IP", value: net.ip }] : []),
              ...(net?.gateway ? [{ icon: Globe, label: "Gateway", value: net.gateway }] : []),
              ...(net?.dns ? [{ icon: Globe, label: "DNS", value: net.dns }] : []),
            ]
            const missing = components ? missingReason(item.component_uid, components) : null
            const comp = components?.get(item.component_uid)
            const size = sizes?.get(item.component_uid)
            return (
              <div key={idx} className="flex flex-col items-center relative">
                <div className="absolute top-0 h-0.5 pointer-events-none" style={{ left: '-50vw', right: '-50vw', background: 'rgb(113 113 122 / 0.35)' }} />
                <div className="w-px h-5" style={s.line} />
                <StatHint
                  className="block"
                  hint={
                    <HintCard
                      title={<span className="font-mono">{item.component_uid}</span>}
                      rows={[
                        ...(missing ? [{ label: "deploy would fail", value: missing, color: "#f38ba8" }] : []),
                        { label: "download", value: comp?.download_status?.toLowerCase() ?? "—" },
                        { label: "status", value: comp?.status?.toLowerCase() ?? "not in a library" },
                        ...(size != null ? [{ label: "on disk", value: formatGb(size) }] : []),
                        { label: "placement", value: item.nested == null ? "default" : item.nested ? "nested" : "endpoint" },
                        ...(placement.filter((p) => p.label !== "Placement").length
                          ? [{ label: "overrides", value: placement.filter((p) => p.label !== "Placement").map((p) => `${p.label} ${p.value}`).join(", ") }]
                          : []),
                      ]}
                    />
                  }
                >
                <div
                  className={cn("relative rounded-lg border px-3 py-2 text-center min-w-[120px] shadow-sm", missing && "border-2 border-dashed")}
                  style={missing ? { borderColor: "#f38ba8", background: "#f38ba81a" } : { ...s.border, ...s.bg }}
                >
                  {missing && (
                    <span className="absolute -top-2 right-1 rounded bg-[#f38ba8] px-1 text-[9px] font-semibold uppercase text-[#11111b]">
                      missing
                    </span>
                  )}
                  <div
                    className="text-xs uppercase tracking-wider font-medium"
                    style={s.textMuted}
                  >
                    {typeLabel}
                    {version && <span className="ml-1 normal-case">{version}</span>}
                  </div>
                  <div className="text-xs font-semibold mt-0.5" style={s.text}>
                    {item.hostname ?? "—"}
                  </div>
                  {item.vlan_id != null && item.vlan_id !== 0 && <VlanBadge vlan={item.vlan_id} />}
                  {hasSpecs && (
                    <div className="mt-1.5 pt-1.5 border-t space-y-0.5 text-left" style={{ borderColor: `${hex}33` }}>
                      {item.vcpu != null && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <Cpu className="h-2.5 w-2.5 shrink-0" style={s.textMuted} />
                          <span className="text-muted-foreground">vCPU</span>
                          <span className="ml-auto" style={s.text}>{item.vcpu}</span>
                        </div>
                      )}
                      {item.vmem != null && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <MemoryStick className="h-2.5 w-2.5 shrink-0" style={s.textMuted} />
                          <span className="text-muted-foreground">vMem</span>
                          <span className="ml-auto" style={s.text}>{item.vmem} GB</span>
                        </div>
                      )}
                      {item.vnics != null && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <Network className="h-2.5 w-2.5 shrink-0" style={s.textMuted} />
                          <span className="text-muted-foreground">vNICs</span>
                          <span className="ml-auto" style={s.text}>{item.vnics}</span>
                        </div>
                      )}
                      {item.vdisks != null && item.vdisks.length > 0 && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <HardDrive className="h-2.5 w-2.5 shrink-0" style={s.textMuted} />
                          <span className="text-muted-foreground">Disks</span>
                          <span className="ml-auto" style={s.text}>
                            {item.vdisks.join("+")} GB
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {placement.length > 0 && (
                    <div className="mt-1.5 pt-1.5 border-t space-y-0.5 text-left" style={{ borderColor: `${hex}33` }}>
                      {placement.map(({ icon: Icon, label, value }) => (
                        <div key={label} className="flex items-center gap-1.5 text-xs">
                          <Icon className="h-2.5 w-2.5 shrink-0" style={s.textMuted} />
                          <span className="text-muted-foreground">{label}</span>
                          <span className="ml-auto pl-2 font-mono" style={s.text}>{value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                </StatHint>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
