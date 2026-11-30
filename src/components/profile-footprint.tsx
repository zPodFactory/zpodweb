import { Cpu, HardDrive, MemoryStick, Server } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Footprint } from "@/lib/footprint"
import { formatGb } from "@/lib/stats"
import { StatHint } from "@/components/stats/stat-hint"

const fmtGb = formatGb

/** A profile's size at a glance: VMs, vCPU, memory, disk. "+" where some item's size is unknown,
 *  so that total is a floor; the breakdown per item on hover. */
export function ProfileFootprint({ f, className }: { f: Footprint; className?: string }) {
  const plus = f.partial ? "+" : ""
  const stats = [
    { icon: Server, value: `${f.vms}`, unit: f.vms === 1 ? "VM" : "VMs" },
    { icon: Cpu, value: `${f.vcpu}${plus}`, unit: "vCPU" },
    { icon: MemoryStick, value: `${f.vmem}${plus}`, unit: "GB" },
    { icon: HardDrive, value: `${fmtGb(f.disk)}${f.diskPartial ? "+" : ""}`, unit: "disk" },
  ]
  const title = [
    "Per VM: the profile's own sizing, else the library's. Nested VMs run inside the ESXi hosts and are not counted.",
    ...f.items.map((i) => {
      const name = i.hostname ? `${i.component_uid} (${i.hostname})` : i.component_uid
      const size =
        i.from === "unknown"
          ? "size unknown"
          : `${i.vcpu} vCPU, ${i.vmem} GB${i.disk !== null ? `, ${fmtGb(i.disk)} disk` : ""} · ${i.from === "profile" ? "profile" : i.from === "library" ? "library" : "profile + library"}`
      return `${name}: ${size}${i.nested ? " · nested, not counted" : ""}`
    }),
  ].join("\n")
  return (
    <StatHint hint={<div className="whitespace-pre-line">{title}</div>}>
    <div className={cn("flex items-center gap-3 text-xs", className)}>
      {stats.map(({ icon: Icon, value, unit }) => (
        <span key={unit} className="inline-flex items-center gap-1 whitespace-nowrap">
          <Icon className="h-3.5 w-3.5 text-[#89b4fa]/80" />
          <span className="font-semibold tabular-nums text-foreground">{value}</span>
          <span className="text-muted-foreground">{unit}</span>
        </span>
      ))}
    </div>
    </StatHint>
  )
}
