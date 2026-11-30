import type { ReactNode } from "react"

/** A component's VLAN tag, as on the zPod topology and the profile trunk */
export function VlanBadge({ vlan, hint, children }: { vlan: number; hint?: string; children?: ReactNode }) {
  return (
    <div className="mt-1 inline-flex items-center gap-1 rounded border border-[#89b4fa]/40 bg-[#89b4fa]/10 px-1.5 text-[10px] font-mono text-[#89b4fa]" data-hint={hint}>
      VLAN {vlan}
      {children}
    </div>
  )
}
