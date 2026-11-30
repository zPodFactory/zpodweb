import type { ComponentFull, ProfileItem } from "@/types"

export interface FootprintItem {
  component_uid: string
  hostname: string | null
  vcpu: number | null
  /** GB */
  vmem: number | null
  /** GB, all disks; null when neither the profile nor the library knows any */
  disk: number | null
  /** The OS disk is unknown (no library sizing), so disk counts the profile's disks only: a floor */
  diskFloor?: boolean
  /** Where vCPU and memory came from */
  from: "profile" | "library" | "mixed" | "unknown"
  /** Deployed inside the zPod's ESXi hosts: its size comes out of theirs, so the totals leave it out */
  nested: boolean
}

export interface Footprint {
  /** L1 VMs only, as the endpoint runs them; nested items are listed in items but not counted */
  vms: number
  vcpu: number
  /** GB */
  vmem: number
  /** GB */
  disk: number
  /** Some item's vCPU or memory is unknown (no override, no library sizing): the totals are a floor */
  partial: boolean
  /** Same, for disks */
  diskPartial: boolean
  items: FootprintItem[]
}

/**
 * A VM's disks as zpodcore deploys them: a profile's vdisks size Hard disk 2 onward (the OS disk,
 * disk 1, keeps the library's size), and library disks the profile leaves out keep theirs.
 */
export function itemDisks(profile: number[] | null, library: number[] | null): number[] | null {
  if (!library?.length) return profile?.length ? profile : null
  if (!profile?.length) return library
  const rest = library.slice(1)
  return [library[0], ...Array.from({ length: Math.max(profile.length, rest.length) }, (_, i) => profile[i] ?? rest[i])]
}

/** A profile's size: each item's own override where the profile sets one, else the component's
 *  library sizing. Items neither knows (a vcsa, a component not downloaded) make it partial. */
export function profileFootprint(items: ProfileItem[], components: Map<string, ComponentFull>): Footprint {
  const resolved = items.map((item): FootprintItem => {
    const comp = components.get(item.component_uid)
    const lib = comp?.default_sizing ?? null
    // zcore takes only its filer disk from the profile; zpodcore ignores further entries
    const zcore = (comp?.component_name ?? item.component_uid.split("-")[0]) === "zcore"
    const profileDisks = zcore ? (item.vdisks?.slice(0, 1) ?? null) : (item.vdisks ?? null)
    const vcpu = item.vcpu ?? lib?.vcpu ?? null
    const vmem = item.vmem ?? lib?.vmem ?? null
    const disks = itemDisks(profileDisks, lib?.vdisks ?? null)
    const own = [item.vcpu, item.vmem].filter((v) => v != null).length
    const from = vcpu === null || vmem === null ? "unknown" : own === 2 ? "profile" : own === 0 ? "library" : "mixed"
    return {
      component_uid: item.component_uid,
      hostname: item.hostname,
      vcpu,
      vmem,
      disk: disks ? disks.reduce((a, b) => a + b, 0) : null,
      diskFloor: disks !== null && !lib?.vdisks?.length,
      from,
      // as zpodcore places it: the item's own nested, else the library's (component_placement)
      nested: item.nested ?? comp?.component_isnested ?? false,
    }
  })
  const l1 = resolved.filter((i) => !i.nested)
  return {
    vms: l1.length,
    vcpu: l1.reduce((a, i) => a + (i.vcpu ?? 0), 0),
    vmem: l1.reduce((a, i) => a + (i.vmem ?? 0), 0),
    disk: l1.reduce((a, i) => a + (i.disk ?? 0), 0),
    partial: l1.some((i) => i.vcpu === null || i.vmem === null),
    diskPartial: l1.some((i) => i.disk === null || i.diskFloor),
    items: resolved,
  }
}
