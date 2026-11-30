import { Layers } from "lucide-react"
import {
  componentStyles,
  extractComponentType,
  extractComponentVersion,
  getComponentHex,
} from "@/lib/component-colors"
import { DEPLOY_VLANS } from "@/lib/network-utils"
import { cn } from "@/lib/utils"
import type { ProfileItem } from "@/types"

type Steps = (ProfileItem | ProfileItem[])[]

const TRUNK_LINE = { background: "rgb(113 113 122 / 0.35)" }

/** One accent per deploy step, as the Networks topology colors its groups: step 1 is zcore's
 *  amber (the zCore Networks group), the next ones cycle through the other Catppuccin accents. */
const STEP_COLORS = ["#fbbf24", "#b4befe", "#94e2d5", "#fab387", "#89b4fa", "#a6e3a1", "#f5c2e7", "#89dceb"]
const stepColor = (idx: number) => STEP_COLORS[idx % STEP_COLORS.length]

/** The Networks topology's group bracket: a line under the step's components with short ticks
 *  at both ends, and the step's label below it, all in the step's color. */
function StepBracket({ color, label, compact }: { color: string; label: string; compact?: boolean }) {
  return (
    // mt-auto: brackets of a row line up at the bottom; the drops above stretch to fill the gap
    <div className={cn("mt-auto flex w-full flex-col items-center", compact ? "pt-1.5" : "pt-2.5")}>
      <div
        className={cn("h-[6px] border-x-[1.5px] border-b-[1.5px]", compact ? "w-[calc(100%+12px)]" : "w-[calc(100%+20px)]")}
        style={{ borderColor: color }}
      />
      <div className={cn("whitespace-nowrap font-semibold", compact ? "mt-0.5 text-[10px]" : "mt-1 text-[11px]")} style={{ color }}>
        {label}
      </div>
    </div>
  )
}

/** A component's drop from the trunk line to its box: at least `height`, and longer when a taller
 *  box in the same row pushes the step bracket down, so every box sits right on its bracket */
function Drop({ uid, height }: { uid: string; height: string }) {
  const isZcore = extractComponentType(uid) === "zcore"
  return (
    <>
      <div className="absolute top-0 h-0.5 pointer-events-none" style={{ left: "-50vw", right: "-50vw", ...TRUNK_LINE }} />
      <div
        className={cn("w-px flex-1", height, isZcore && "bg-amber-500/40")}
        style={isZcore ? undefined : componentStyles(getComponentHex(uid)).line}
      />
    </>
  )
}
const FADE_EDGES = {
  WebkitMaskImage: "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
  maskImage: "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
}

/** The address a profile item gets, as far as it is known before the zPod exists: zcore is always
 *  .2 of the management network, a host ID is x.x.x.N, a fixed IP is itself, the rest is automatic. */
function plannedAddress(item: ProfileItem): string {
  if (extractComponentType(item.component_uid) === "zcore") return "x.x.x.2"
  if (item.network?.ip) return item.network.ip
  if (item.host_id != null) return `x.x.x.${item.host_id}`
  return "auto"
}

function ItemBox({ item }: { item: ProfileItem }) {
  const isZcore = extractComponentType(item.component_uid) === "zcore"
  const hex = getComponentHex(item.component_uid)
  const s = componentStyles(hex)
  const version = extractComponentVersion(item.component_uid)
  const sizing = [
    item.vcpu != null ? `${item.vcpu} vCPU` : null,
    item.vmem != null ? `${item.vmem} GB` : null,
  ].filter(Boolean)
  const disks = item.vdisks?.length ? `${item.vdisks.join("+")} GB disk` : null
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2 text-center min-w-[110px] shadow-sm whitespace-nowrap",
        isZcore && "border-amber-500/50 bg-amber-500/10"
      )}
      style={isZcore ? undefined : { ...s.border, ...s.bg }}
    >
      <div
        className={cn("text-xs uppercase tracking-wider font-medium", isZcore && "text-amber-400/70")}
        style={isZcore ? undefined : s.textMuted}
      >
        {extractComponentType(item.component_uid)}
        {version && <span className="ml-1 normal-case">{version}</span>}
      </div>
      <div className={cn("text-xs font-semibold mt-0.5", isZcore && "text-amber-300")} style={isZcore ? undefined : s.text}>
        {item.hostname ?? (isZcore ? "zcore" : "—")}
      </div>
      <div className="text-xs text-muted-foreground font-mono mt-0.5">{plannedAddress(item)}</div>
      {(sizing.length > 0 || disks) && (
        <div className="text-[11px] text-muted-foreground/80 font-mono mt-0.5">
          {sizing.join(" · ")}
          {sizing.length > 0 && disks && <br />}
          {disks}
        </div>
      )}
      {(item.vlan_id != null || item.nested) && (
        <div className="mt-1 flex justify-center gap-1">
          {item.vlan_id != null && (
            <span className="rounded border border-[#fab387]/40 bg-[#fab387]/10 px-1 text-[10px] font-mono text-[#fab387]">
              VLAN {item.vlan_id}
              {DEPLOY_VLANS[item.vlan_id] ? ` · ${DEPLOY_VLANS[item.vlan_id]}` : ""}
            </span>
          )}
          {item.nested && (
            <span className="inline-flex items-center gap-0.5 rounded border border-[#cba6f7]/40 bg-[#cba6f7]/10 px-1 text-[10px] text-[#cba6f7]">
              <Layers className="h-2.5 w-2.5" />
              nested
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** A profile drawn like the zPod page's Network Topology, before the zPod exists: the NSX T0 and
 *  the zPod's T1, the trunk segment, then every deploy step left to right (parallel ones framed). */
export function ProfileTopology({ name, steps }: { name: string; steps: Steps }) {
  return (
    <div className="py-5 px-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex flex-col items-center min-w-fit">
        <div className="flex flex-col items-start">
          <div className="rounded-lg border-2 border-blue-500/50 bg-blue-500/10 px-6 py-2 text-center shadow-md shadow-blue-500/5 min-w-[180px]">
            <div className="text-xs uppercase tracking-widest text-blue-400/70 font-medium">NSX T0</div>
            <div className="text-sm font-bold text-blue-300">endpoint T0</div>
          </div>
          <div className="flex items-stretch gap-4 ml-[89px]">
            <div className="w-px bg-gradient-to-b from-blue-500/40 to-purple-500/40 min-h-[28px]" />
            <div className="text-xs text-muted-foreground/70 italic py-1.5">NSX T0/T1 Auto-plumbing</div>
          </div>
          <div className="rounded-lg border-2 border-purple-500/50 bg-purple-500/10 px-6 py-2 text-center shadow-md shadow-purple-500/5 min-w-[180px]">
            <div className="text-xs uppercase tracking-widest text-purple-400/70 font-medium">NSX T1</div>
            <div className="text-sm font-bold text-purple-300">zPod-{name}-tier1</div>
          </div>
          <div className="flex items-stretch gap-4 ml-[89px]">
            <div className="w-0.5 bg-gradient-to-b from-purple-500/30 to-zinc-500/40 min-h-[36px]" />
            <div className="text-xs text-muted-foreground space-y-0.5 py-1.5">
              <div className="font-mono text-foreground/80">zPod-{name}-segment</div>
              <div className="italic">VLANs [0-4094] (802.1Q Trunk)</div>
            </div>
          </div>
        </div>

        <div className="relative w-full overflow-hidden" style={FADE_EDGES}>
          <div className="flex justify-center gap-x-8 gap-y-5 flex-wrap px-4 pb-1">
            {steps.map((step, idx) => {
              const items = Array.isArray(step) ? step : [step]
              return (
                <div key={idx} className="flex flex-col items-center">
                  <div className="flex flex-1 items-stretch gap-3">
                    {items.map((item, i) => (
                      <div key={i} className="flex flex-col items-center relative">
                        <Drop uid={item.component_uid} height="min-h-5" />
                        <ItemBox item={item} />
                      </div>
                    ))}
                  </div>
                  <StepBracket
                    color={stepColor(idx)}
                    label={`Step ${idx + 1}${items.length > 1 ? " · parallel" : ""}`}
                  />
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/** A component box on a card: type, version, and a ×count badge when the step deploys several */
function MiniBox({ uid, count }: { uid: string; count: number }) {
  const isZcore = extractComponentType(uid) === "zcore"
  const s = componentStyles(getComponentHex(uid))
  return (
    <div className="flex flex-col items-center relative" data-hint={uid}>
      <Drop uid={uid} height="min-h-3" />
      <div
        className={cn(
          "relative rounded-md border px-3 py-1.5 text-center min-w-[78px] whitespace-nowrap",
          isZcore && "border-amber-500/50 bg-amber-500/10"
        )}
        style={isZcore ? undefined : { ...s.border, ...s.bg }}
      >
        <div
          className={cn("text-[11px] uppercase tracking-wider font-semibold", isZcore && "text-amber-300")}
          style={isZcore ? undefined : s.text}
        >
          {extractComponentType(uid)}
        </div>
        <div className={cn("text-[11px] font-mono", isZcore && "text-amber-400/70")} style={isZcore ? undefined : s.textMuted}>
          {extractComponentVersion(uid)}
        </div>
        {count > 1 && (
          <span
            className="absolute -top-2 -right-2 rounded-full border bg-background px-1.5 text-[10px] font-mono font-semibold leading-4"
            style={{ ...s.border, ...s.text }}
          >
            ×{count}
          </span>
        )}
      </div>
    </div>
  )
}

/** The compact version for gallery cards (wide enough for a profile's steps on one line): the zPod's T1, the trunk, and per deploy step one box per
 *  component (×count) hanging from it, with the step's bracket underneath. */
export function ProfileTopologyMini({ steps }: { steps: Steps }) {
  const grouped = steps.map((step) => {
    const counts = new Map<string, number>()
    for (const item of Array.isArray(step) ? step : [step]) {
      counts.set(item.component_uid, (counts.get(item.component_uid) ?? 0) + 1)
    }
    return [...counts]
  })
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-3 pt-4 pb-4 bg-muted/30 min-h-[220px]">
      <div className="rounded-md border-2 border-purple-500/50 bg-purple-500/10 px-5 py-1 text-center shadow-sm shadow-purple-500/5">
        <div className="text-[10px] uppercase tracking-widest text-purple-400/70 font-medium">NSX T1</div>
        <div className="text-xs font-bold text-purple-300">zPod tier1</div>
      </div>
      <div className="w-0.5 h-5 bg-gradient-to-b from-purple-500/40 to-zinc-500/40" />
      <div className="relative w-full overflow-hidden" style={FADE_EDGES}>
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-3 px-2">
          {grouped.map((group, idx) => (
            <div key={idx} className="flex flex-col items-center">
              <div className="flex flex-1 items-stretch gap-2">
                {group.map(([uid, n]) => (
                  <MiniBox key={uid} uid={uid} count={n} />
                ))}
              </div>
              <StepBracket compact color={stepColor(idx)} label={`Step ${idx + 1}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
