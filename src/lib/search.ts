import type { ComponentFull, Endpoint, Library, PermissionGroup, Profile, Setting, User, Zpod } from "@/types"

export type SearchKind = "page" | "zpod" | "network" | "vm" | "component" | "profile" | "library" | "endpoint" | "user" | "group" | "setting"

export interface SearchItem {
  kind: SearchKind
  title: string
  /** a second line: domain, owner, version, ... */
  detail?: string
  /** every text the query is matched against, lowercased */
  terms: string[]
  to: string
}

export interface SearchSources {
  zpods: Zpod[]
  components: ComponentFull[]
  profiles: Profile[]
  libraries: Library[]
  endpoints: Endpoint[]
  users: User[]
  groups: PermissionGroup[]
  settings: Setting[]
  /** Superadmin-only pages (Factory) are listed for superadmins only */
  superadmin?: boolean
}

const PAGES: [string, string][] = [
  ["Dashboard", "/"],
  ["zPods", "/zpods"],
  ["Profiles", "/profiles"],
  ["Metrics", "/metrics"],
  ["Libraries", "/libraries"],
  ["Components", "/components"],
  ["Endpoints", "/endpoints"],
  ["Factory", "/factory"],
  ["Access", "/access"],
  ["Settings", "/settings"],
  ["About", "/about"],
]

const lc = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).map((x) => x.toLowerCase())

/** Everything worth finding, flat, each with where it opens */
export function buildIndex(s: SearchSources): SearchItem[] {
  const out: SearchItem[] = PAGES.filter(([, to]) => s.superadmin || to !== "/factory").map(([title, to]) => ({ kind: "page", title, terms: lc([title]), to }))
  for (const z of s.zpods) {
    const owner = z.permissions?.find((p) => p.permission === "OWNER")?.users?.[0]?.username
    out.push({ kind: "zpod", title: z.name, detail: [z.domain, z.profile, owner].filter(Boolean).join(" · "), terms: lc([z.name, z.domain, z.description, z.profile]), to: `/zpods/${z.id}` })
    for (const n of z.networks ?? []) {
      out.push({ kind: "network", title: n.cidr, detail: `${z.name}${n.name ? ` · ${n.name}` : ""}${n.vlan_id ? ` · VLAN ${n.vlan_id}` : ""}`, terms: lc([n.cidr, n.name, n.gateway, n.vlan_id != null ? `vlan ${n.vlan_id}` : null]), to: `/zpods/${z.id}?tab=networks&network=${encodeURIComponent(n.cidr)}` })
    }
    for (const c of z.components ?? []) {
      const name = c.fqdn ?? c.hostname ?? c.component.component_uid
      out.push({ kind: "vm", title: name, detail: `${z.name} · ${c.component.component_uid}${c.ip ? ` · ${c.ip}` : ""}`, terms: lc([c.fqdn, c.hostname, c.ip]), to: `/zpods/${z.id}?tab=components` })
    }
  }
  for (const c of s.components) {
    if (c.status === "DELETED") continue
    out.push({ kind: "component", title: c.component_uid, detail: `${c.component_description} · ${c.library_name} · ${c.status.toLowerCase()}`, terms: lc([c.component_uid, c.component_name, c.component_description, c.filename]), to: `/components?status=ALL&q=${encodeURIComponent(c.component_uid)}` })
  }
  for (const p of s.profiles) out.push({ kind: "profile", title: p.name, terms: lc([p.name]), to: `/profiles?profile=${encodeURIComponent(p.name)}` })
  for (const l of s.libraries) out.push({ kind: "library", title: l.name, detail: l.git_url, terms: lc([l.name, l.description, l.git_url]), to: `/components?library=${encodeURIComponent(l.name)}` })
  for (const e of s.endpoints) out.push({ kind: "endpoint", title: e.name, detail: e.description, terms: lc([e.name, e.description]), to: `/endpoints/${e.id}` })
  for (const u of s.users) out.push({ kind: "user", title: u.username, detail: u.email, terms: lc([u.username, u.email, u.description]), to: `/access?tab=users&user=${u.id}` })
  for (const g of s.groups) out.push({ kind: "group", title: g.name, detail: `${g.users.length} member(s)`, terms: lc([g.name]), to: `/access?tab=groups&group=${g.id}` })
  for (const st of s.settings) out.push({ kind: "setting", title: st.name, detail: st.description ?? undefined, terms: lc([st.name, st.description]), to: `/settings?setting=${encodeURIComponent(st.name)}` })
  return out
}

/** Items whose terms hold every word of the query; a term starting with the query ranks first,
 *  then fewer characters around the match; pages and zPods before the rest on a tie */
export function search(index: SearchItem[], query: string, limit = 50): SearchItem[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const q = words.join(" ")
  const scored: [number, SearchItem][] = []
  for (const it of index) {
    if (!words.every((w) => it.terms.some((t) => t.includes(w)))) continue
    let best = 3
    for (const t of it.terms) {
      if (t === q) best = Math.min(best, 0)
      else if (t.startsWith(q)) best = Math.min(best, 1)
      else if (t.includes(q)) best = Math.min(best, 2)
    }
    scored.push([best * 1000 + Math.min(999, it.title.length) + (it.kind === "page" || it.kind === "zpod" ? 0 : 500), it])
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, it]) => it)
}
