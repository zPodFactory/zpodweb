import { flattenProfileItems } from "@/lib/profile-utils"
import { isBuilding } from "@/lib/zpod-utils"
import type { ProfileItem, Zpod } from "@/types"

type Steps = (ProfileItem | ProfileItem[])[]

export interface Chip {
  uid: string
  total: number
  active: number
}

/** One chip per component uid, from the zPod's live components: the profile it came from may
 *  have changed since (another version, more or fewer VMs). Only while it builds does its profile
 *  add what is still to come, as pending chips; `active` is how many instances are up. */

export function componentChips(zpod: Zpod, steps: Steps): Chip[] {
  const chips = new Map<string, Chip>()
  const chip = (uid: string) => {
    let c = chips.get(uid)
    if (!c) chips.set(uid, (c = { uid, total: 0, active: 0 }))
    return c
  }
  const deployed = new Map<string, number>()
  for (const c of zpod.components ?? []) {
    const uid = c.component.component_uid
    deployed.set(uid, (deployed.get(uid) ?? 0) + 1)
    if (c.status === "ACTIVE") chip(uid).active++
    else chip(uid)
  }
  const planned = new Map<string, number>()
  if (isBuilding(zpod.status)) {
    for (const item of flattenProfileItems(steps)) {
      chip(item.component_uid)
      planned.set(item.component_uid, (planned.get(item.component_uid) ?? 0) + 1)
    }
  }
  for (const c of chips.values()) c.total = Math.max(planned.get(c.uid) ?? 0, deployed.get(c.uid) ?? 0)
  return [...chips.values()]
}

