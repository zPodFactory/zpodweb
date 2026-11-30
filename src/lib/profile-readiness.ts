import type { ComponentFull, ProfileItem } from "@/types"

export type MissingReason = "unknown" | "disabled" | "not downloaded"

/** Why a profile item's component would make a deploy fail, or null when it is ready:
 *  not in any library, disabled, or its file not downloaded */
export function missingReason(uid: string, byUid: Map<string, ComponentFull>): MissingReason | null {
  const c = byUid.get(uid)
  if (!c) return "unknown"
  if (c.status !== "ACTIVE") return "disabled"
  if (c.download_status !== "COMPLETED") return "not downloaded"
  return null
}

/** The profile's items whose component isn't ready, once per component */
export function missingComponents(items: ProfileItem[], byUid: Map<string, ComponentFull>): { uid: string; reason: MissingReason }[] {
  const seen = new Map<string, MissingReason>()
  for (const i of items) {
    const r = missingReason(i.component_uid, byUid)
    if (r && !seen.has(i.component_uid)) seen.set(i.component_uid, r)
  }
  return [...seen].map(([uid, reason]) => ({ uid, reason }))
}
