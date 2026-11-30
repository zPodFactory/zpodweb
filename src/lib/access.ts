/** Effective access from the grant graph (GET /stats/access): who reaches which endpoint and zPod,
 *  through what. Pure, so the Access page's matrices, user check and impact previews agree. */

export interface AccessGrant {
  permission: string
  user_ids: number[]
  group_ids: number[]
}
export interface AccessGraph {
  users: { id: number; username: string; superadmin: boolean; status: string }[]
  groups: { id: number; name: string; user_ids: number[] }[]
  endpoints: { id: number; name: string; grants: AccessGrant[] }[]
  zpods: { id: number; name: string; endpoint_id: number | null; profile: string; status: string; grants: AccessGrant[] }[]
}

/** How a user holds a right: superadmin, granted directly, or through a group */
export type Source = { kind: "superadmin" } | { kind: "direct" } | { kind: "group"; group: string }
export interface Right {
  sources: Source[]
  /** zPods: the strongest role held (OWNER > ADMIN > USER) */
  role?: string
}

const RANK: Record<string, number> = { OWNER: 3, ADMIN: 2, USER: 1 }

/** The groups a user is in, leaving out one (an impact preview) and possibly the user's own membership in it */
function groupsOf(g: AccessGraph, userId: number, without?: { groupId: number; userId?: number }): Map<number, string> {
  const out = new Map<number, string>()
  for (const gr of g.groups) {
    if (!gr.user_ids.includes(userId)) continue
    if (without && gr.id === without.groupId && (without.userId === undefined || without.userId === userId)) continue
    out.set(gr.id, gr.name)
  }
  return out
}

function sourcesOf(grants: AccessGrant[], userId: number, groups: Map<number, string>): { sources: Source[]; role?: string } {
  const sources: Source[] = []
  let role: string | undefined
  for (const gr of grants) {
    const via: Source[] = []
    if (gr.user_ids.includes(userId)) via.push({ kind: "direct" })
    for (const gid of gr.group_ids) if (groups.has(gid)) via.push({ kind: "group", group: groups.get(gid)! })
    if (via.length) {
      sources.push(...via)
      if (!role || (RANK[gr.permission] ?? 0) > (RANK[role] ?? 0)) role = gr.permission
    }
  }
  return { sources, role }
}

/** Every endpoint the user can deploy on, with how */
export function endpointRights(g: AccessGraph, userId: number, without?: { groupId: number; userId?: number }): Map<number, Right> {
  const user = g.users.find((u) => u.id === userId)
  const groups = groupsOf(g, userId, without)
  const out = new Map<number, Right>()
  for (const e of g.endpoints) {
    if (user?.superadmin) out.set(e.id, { sources: [{ kind: "superadmin" }] })
    else {
      const { sources } = sourcesOf(e.grants, userId, groups)
      if (sources.length) out.set(e.id, { sources })
    }
  }
  return out
}

/** Every zPod the user can see or manage, with the role and how */
export function zpodRights(g: AccessGraph, userId: number, without?: { groupId: number; userId?: number }): Map<number, Right> {
  const user = g.users.find((u) => u.id === userId)
  const groups = groupsOf(g, userId, without)
  const out = new Map<number, Right>()
  for (const z of g.zpods) {
    const { sources, role } = sourcesOf(z.grants, userId, groups)
    if (user?.superadmin) out.set(z.id, { sources: [{ kind: "superadmin" }, ...sources], role: role ?? "SUPERADMIN" })
    else if (sources.length) out.set(z.id, { sources, role })
  }
  return out
}

/** What removing a group (or one member from it) takes away: per user, the endpoints and zPods lost */
export function impact(g: AccessGraph, groupId: number, userId?: number): { user: string; endpoints: string[]; zpods: string[] }[] {
  const group = g.groups.find((x) => x.id === groupId)
  if (!group) return []
  const members = userId === undefined ? group.user_ids : [userId]
  const out = []
  for (const uid of members) {
    const without = { groupId, userId }
    const beforeE = endpointRights(g, uid)
    const afterE = endpointRights(g, uid, without)
    const beforeZ = zpodRights(g, uid)
    const afterZ = zpodRights(g, uid, without)
    const endpoints = g.endpoints.filter((e) => beforeE.has(e.id) && !afterE.has(e.id)).map((e) => e.name)
    const zpods = g.zpods.filter((z) => beforeZ.has(z.id) && !afterZ.has(z.id)).map((z) => z.name)
    if (endpoints.length || zpods.length) out.push({ user: g.users.find((u) => u.id === uid)?.username ?? `#${uid}`, endpoints, zpods })
  }
  return out
}

/** Why a user can't deploy on an endpoint, in a sentence (null: they can) */
export function whyNot(g: AccessGraph, userId: number, endpointId: number): string | null {
  const user = g.users.find((u) => u.id === userId)
  const ep = g.endpoints.find((e) => e.id === endpointId)
  if (!user || !ep) return "Unknown user or endpoint"
  if (endpointRights(g, userId).has(endpointId)) return null
  if (user.status !== "ENABLED") return `${user.username} is ${user.status.toLowerCase()}`
  const viaGroups = ep.grants.flatMap((gr) => gr.group_ids).map((id) => g.groups.find((x) => x.id === id)?.name).filter(Boolean)
  return viaGroups.length
    ? `${ep.name} is granted to ${viaGroups.join(", ")}, and ${user.username} is in none of them: add them to one, or grant ${ep.name} to them directly`
    : `Nobody but superadmins can deploy on ${ep.name} yet: grant it to ${user.username} or to a group of theirs`
}

export const sourceLabel = (s: Source) => (s.kind === "group" ? `group ${s.group}` : s.kind)

/** What a group itself is granted: endpoints, and zPods with the strongest role (members get these too) */
export function groupRights(g: AccessGraph, groupId: number): { endpoints: Map<number, Right>; zpods: Map<number, Right> } {
  const group = g.groups.find((x) => x.id === groupId)
  const self = new Map(group ? [[group.id, group.name]] : [])
  const endpoints = new Map<number, Right>()
  const zpods = new Map<number, Right>()
  // -1: no user, so only the group's own grants count
  for (const e of g.endpoints) {
    const { sources } = sourcesOf(e.grants, -1, self)
    if (sources.length) endpoints.set(e.id, { sources })
  }
  for (const z of g.zpods) {
    const { sources, role } = sourcesOf(z.grants, -1, self)
    if (sources.length) zpods.set(z.id, { sources, role })
  }
  return { endpoints, zpods }
}
