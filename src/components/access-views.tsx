import { useMemo, useState } from "react"
import { Link } from "react-router"
import { ShieldCheck, Users } from "lucide-react"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatHint } from "@/components/stats/stat-hint"
import { HintTree } from "@/components/tree-trunk"
import { endpointRights, groupRights, sourceLabel, whyNot, zpodRights, type AccessGraph, type Right, type Source } from "@/lib/access"
import { cn } from "@/lib/utils"

const SOURCE_COLOR: Record<Source["kind"], string> = { superadmin: "#cba6f7", direct: "#94e2d5", group: "#a6adc8" }
const OWNER = "#f9e2af"
const ENDPOINT = "#89b4fa"

/** A matrix cell: solid for a direct grant, dashed for a group's, a shield for a superadmin */
function Cell({ right, label }: { right: Right | undefined; label?: string }) {
  if (!right) return <span className="text-muted-foreground/40">·</span>
  const superadmin = right.sources.some((s) => s.kind === "superadmin")
  const direct = right.sources.some((s) => s.kind === "direct")
  const color = superadmin ? SOURCE_COLOR.superadmin : direct ? SOURCE_COLOR.direct : SOURCE_COLOR.group
  return (
    <StatHint hint={<HintTree title={`${label ?? "Access"} · through`} items={right.sources.map((s) => ({ label: sourceLabel(s), color: SOURCE_COLOR[s.kind] }))} />}>
      <span
        className={cn("inline-flex min-w-[2.25rem] items-center justify-center rounded px-1.5 py-0.5 text-[10px] font-semibold", superadmin ? "" : direct ? "border" : "border border-dashed")}
        style={{ borderColor: color, color, backgroundColor: superadmin ? `${color}22` : undefined }}
      >
        {superadmin ? <ShieldCheck className="h-3 w-3" /> : (right.role ?? "USER").toLowerCase()}
      </span>
    </StatHint>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border" style={{ borderColor: SOURCE_COLOR.direct }} /> direct grant
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border border-dashed" style={{ borderColor: SOURCE_COLOR.group }} /> through a group
      </span>
      <span className="inline-flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5" style={{ color: SOURCE_COLOR.superadmin }} /> superadmin (everything)
      </span>
    </div>
  )
}

/**
 * Who a view is about: "users" or "groups" (every one, the matrices only), or one of them,
 * "u:<id>" or "g:<id>"
 */
type Who = string

export function WhoSelect({ graph, value, onChange, all = false }: { graph: AccessGraph; value: Who; onChange: (v: Who) => void; all?: boolean }) {
  const id = Number(value.slice(2))
  const label =
    value === "users"
      ? "All users"
      : value === "groups"
        ? "All groups"
        : value.startsWith("g:")
          ? `group ${graph.groups.find((g) => g.id === id)?.name ?? ""}`
          : graph.users.find((u) => u.id === id)?.username
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-auto text-xs" aria-label="User or group">
        <SelectValue>{label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {all && (
          <>
            <SelectItem value="users">All users</SelectItem>
            <SelectItem value="groups">All groups</SelectItem>
            <SelectSeparator />
          </>
        )}
        <SelectGroup>
          <SelectLabel>Users</SelectLabel>
          {graph.users.map((u) => (
            <SelectItem key={u.id} value={`u:${u.id}`}>
              {u.username}
            </SelectItem>
          ))}
        </SelectGroup>
        {graph.groups.length > 0 && (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Groups</SelectLabel>
              {graph.groups.map((g) => (
                <SelectItem key={g.id} value={`g:${g.id}`}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </>
        )}
      </SelectContent>
    </Select>
  )
}

/** Users or groups × endpoints: who can deploy where, and through what */
export function EndpointsMatrix({ graph }: { graph: AccessGraph }) {
  const [who, setWho] = useState<Who>("users")
  const id = Number(who.slice(2))
  const userRow = (u: AccessGraph["users"][number]) => ({ key: `u${u.id}`, name: u.username, group: false, rights: endpointRights(graph, u.id) })
  const groupRow = (g: AccessGraph["groups"][number]) => ({ key: `g${g.id}`, name: g.name, group: true, rights: groupRights(graph, g.id).endpoints })
  const rows =
    who === "users"
      ? graph.users.filter((u) => u.status === "ENABLED").map(userRow)
      : who === "groups"
        ? graph.groups.map(groupRow)
        : who.startsWith("g:")
          ? graph.groups.filter((g) => g.id === id).map(groupRow)
          : graph.users.filter((u) => u.id === id).map(userRow)
  const groupsOnly = who === "groups" || who.startsWith("g:")
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <WhoSelect graph={graph} value={who} onChange={setWho} all />
        <Legend />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{groupsOnly ? "No group yet." : "No user."}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">{groupsOnly ? "Group" : "User"}</th>
                {graph.endpoints.map((e) => (
                  <th key={e.id} className="px-3 py-2 text-center font-medium">
                    <Link to={`/endpoints/${e.id}?tab=permissions`} className="hover:text-foreground hover:underline">
                      {e.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-border/50 last:border-0">
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {r.group ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3 w-3 text-muted-foreground" />
                        {r.name}
                      </span>
                    ) : (
                      r.name
                    )}
                  </td>
                  {graph.endpoints.map((e) => (
                    <td key={e.id} className="px-3 py-1.5 text-center">
                      <Cell right={r.rights.get(e.id)} label={`${r.group ? `group ${r.name}` : r.name} on ${e.name}`} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Users × zPods: the role each user holds on each zPod, filtered by owner or endpoint */
export function ZpodsMatrix({ graph }: { graph: AccessGraph }) {
  const [endpoint, setEndpoint] = useState("ALL")
  const [owner, setOwner] = useState("ALL")
  const users = graph.users.filter((u) => u.status === "ENABLED")
  const rights = useMemo(() => new Map(users.map((u) => [u.id, zpodRights(graph, u.id)])), [graph, users])
  const zpods = graph.zpods.filter(
    (z) =>
      (endpoint === "ALL" || String(z.endpoint_id) === endpoint) &&
      (owner === "ALL" || z.grants.some((g) => g.permission === "OWNER" && g.user_ids.includes(Number(owner)))),
  )
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={endpoint} onValueChange={setEndpoint}>
          <SelectTrigger className="h-8 w-auto text-xs" aria-label="Endpoint">
            <SelectValue>{endpoint === "ALL" ? "All endpoints" : graph.endpoints.find((e) => String(e.id) === endpoint)?.name}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All endpoints</SelectItem>
            {graph.endpoints.map((e) => (
              <SelectItem key={e.id} value={String(e.id)}>
                {e.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={owner} onValueChange={setOwner}>
          <SelectTrigger className="h-8 w-auto text-xs" aria-label="Owner">
            <SelectValue>{owner === "ALL" ? "All owners" : graph.users.find((u) => String(u.id) === owner)?.username}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All owners</SelectItem>
            {users.map((u) => (
              <SelectItem key={u.id} value={String(u.id)}>
                {u.username}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Legend />
      </div>
      {zpods.length === 0 ? (
        <p className="text-sm text-muted-foreground">No zPod matches.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">User</th>
                {zpods.map((z) => (
                  <th key={z.id} className="px-2 py-2 text-center font-medium">
                    <Link to={`/zpods/${z.id}`} className="hover:text-foreground hover:underline">
                      {z.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-border/50 last:border-0">
                  <td className="px-3 py-1.5 font-mono text-xs">{u.username}</td>
                  {zpods.map((z) => (
                    <td key={z.id} className="px-2 py-1.5 text-center">
                      <Cell right={rights.get(u.id)?.get(z.id)} label={`${u.username} on ${z.name}`} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** The access map: user → how (superadmin, direct, each group) → endpoints → zPods; one colour per
 *  source; an endpoint or zPod out of reach greyed and dashed, its card says why */
function AccessMap({ graph, kind, id, ep, zp }: { graph: AccessGraph; kind: "user" | "group"; id: number; ep: Map<number, Right>; zp: Map<number, Right> }) {
  const isGroup = kind === "group"
  const name = (isGroup ? graph.groups.find((g) => g.id === id)?.name : graph.users.find((u) => u.id === id)?.username) ?? ""
  const superadmin = !isGroup && !!graph.users.find((u) => u.id === id)?.superadmin
  type Node = { key: string; kind: string; name: string; color: string; dim?: boolean; dashed?: boolean; title?: string }
  const how: Node[] = []
  const addHow = (src: Source) => {
    // A group's map: every grant is the group's own
    if (isGroup) {
      if (!how.some((n) => n.key === "grants")) how.push({ key: "grants", kind: "GROUP GRANTS", name: "on this group", color: SOURCE_COLOR.direct })
      return "grants"
    }
    const key = src.kind === "group" ? `g:${src.group}` : src.kind
    if (!how.some((n) => n.key === key))
      how.push(
        src.kind === "group"
          ? { key, kind: "GROUP", name: src.group ?? "", color: SOURCE_COLOR.group }
          : src.kind === "direct"
            ? { key, kind: "DIRECT GRANTS", name: "on this user", color: SOURCE_COLOR.direct }
            : { key, kind: "SUPERADMIN", name: "everything", color: SOURCE_COLOR.superadmin },
      )
    return key
  }
  type Link = { from: string; to: string; color: string; dashed?: boolean; faint?: boolean }
  const links: Link[] = []
  for (const e of graph.endpoints)
    for (const src of ep.get(e.id)?.sources ?? []) links.push({ from: addHow(src), to: `e:${e.id}`, color: src.kind === "group" ? SOURCE_COLOR.direct : SOURCE_COLOR[src.kind], dashed: !isGroup && src.kind === "group" })
  const ownsAny = !isGroup && graph.zpods.some((z) => zp.get(z.id)?.role === "OWNER")
  if (ownsAny) how.push({ key: "owner", kind: "OWNER", name: "zPods they created", color: OWNER })
  for (const z of graph.zpods) {
    const r = zp.get(z.id)
    if (!r) continue
    if (ownsAny && r.role === "OWNER") {
      links.push({ from: "owner", to: `z:${z.id}`, color: OWNER })
      continue
    }
    for (const src of r.sources) {
      if (src.kind === "superadmin") continue
      links.push({ from: addHow(src), to: `z:${z.id}`, color: src.kind === "group" ? SOURCE_COLOR.direct : SOURCE_COLOR[src.kind], dashed: !isGroup && src.kind === "group" })
    }
  }
  if (!how.length) how.push({ key: "none", kind: "NO GRANT", name: isGroup ? "nothing granted to it" : "nothing reaches this user", color: "#6c7086", dashed: true })
  const zpodsShown = graph.zpods.filter((z) => zp.has(z.id) || ep.has(z.endpoint_id ?? -1)).slice(0, 12)
  for (const z of zpodsShown) if (z.endpoint_id != null) links.push({ from: `e:${z.endpoint_id}`, to: `z:${z.id}`, color: "#585b70", faint: true })
  const endpoints: Node[] = graph.endpoints.map((e) => ({ key: `e:${e.id}`, kind: "ENDPOINT", name: e.name, color: ENDPOINT, dim: !ep.has(e.id), dashed: !ep.has(e.id), title: ep.has(e.id) ? `${name} can deploy on ${e.name}` : isGroup ? `${e.name} is not granted to ${name}` : (whyNot(graph, id, e.id) ?? undefined) }))
  const zpods: Node[] = zpodsShown.map((z) => {
    const r = zp.get(z.id)
    return { key: `z:${z.id}`, kind: "ZPOD", name: r?.role ? `${z.name} · ${r.role.toLowerCase()}` : z.name, color: !isGroup && r?.role === "OWNER" ? OWNER : SOURCE_COLOR.direct, dim: !r, dashed: !r }
  })
  const userNode: Node = isGroup
    ? { key: "u", kind: "GROUP", name, color: SOURCE_COLOR.group }
    : { key: "u", kind: superadmin ? "SUPERADMIN" : "USER", name, color: SOURCE_COLOR.superadmin }
  const W = 1180
  const NW = 180
  const NH = 40
  const colX = [0, 300, 620, W - NW]
  const rowH = 54
  const rows = Math.max(how.length, endpoints.length, zpods.length, 1)
  const H = rows * rowH
  const place = (nodes: Node[], x: number, pos: Map<string, { x: number; y: number }>) =>
    nodes.forEach((n, i) => pos.set(n.key, { x, y: (H - nodes.length * rowH) / 2 + i * rowH + rowH / 2 }))
  const pos = new Map<string, { x: number; y: number }>()
  place([userNode], colX[0], pos)
  place(how, colX[1], pos)
  place(endpoints, colX[2], pos)
  place(zpods, colX[3], pos)
  const columns = [[userNode], how, endpoints, zpods]
  const colOf = (key: string) => (key === "u" ? 0 : key.startsWith("e:") ? 2 : key.startsWith("z:") ? 3 : 1)
  // Free horizontal lanes through a column: the gaps between its boxes, and just above and below them
  const lanes = (col: number) => {
    const ys = columns[col].map((n) => pos.get(n.key)!.y).sort((a, b) => a - b)
    if (!ys.length) return []
    return [ys[0] - rowH / 2, ...ys.slice(1).map((y, i) => (ys[i] + y) / 2), ys[ys.length - 1] + rowH / 2]
  }
  const bend = (x1: number, y1: number, x2: number, y2: number) => {
    const mx = (x1 + x2) / 2
    return ` C${mx},${y1} ${mx},${y2} ${x2},${y2}`
  }
  /** A link from a box to one further right: a curve to the next column, and across any column in
   *  between through its nearest free lane, so no line runs through a box */
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }, fromKey: string, toKey: string) => {
    let x = a.x + NW
    let y = a.y
    let d = `M${x},${y}`
    const c1 = colOf(fromKey)
    const c2 = colOf(toKey)
    for (let k = c1 + 1; k < c2; k++) {
      const want = a.y + ((b.y - a.y) * (k - c1)) / (c2 - c1)
      const free = lanes(k)
      const lane = free.length ? free.reduce((best, l) => (Math.abs(l - want) < Math.abs(best - want) ? l : best)) : want
      d += bend(x, y, colX[k] - 8, lane) + ` L${colX[k] + NW + 8},${lane}`
      x = colX[k] + NW + 8
      y = lane
    }
    return d + bend(x, y, b.x, b.y)
  }
  const box = (n: Node) => {
    const p = pos.get(n.key)!
    return (
      <g key={n.key} transform={`translate(${p.x},${p.y - NH / 2})`} opacity={n.dim ? 0.45 : 1}>
        {n.title && <title>{n.title}</title>}
        <rect width={NW} height={NH} rx={6} fill={n.dim ? "#1e1e2e" : n.color} fillOpacity={n.dim ? 1 : 0.08} stroke={n.dim ? "#585b70" : n.color} strokeDasharray={n.dashed ? "4 3" : undefined} />
        <text x={10} y={15} fontSize={10} letterSpacing={0.5} fill={n.dim ? "#6c7086" : n.color}>
          {n.kind}
        </text>
        <text x={10} y={30} fontSize={12} fontWeight={600} fill={n.dim ? "#7f849c" : "#cdd6f4"}>
          {n.name.length > 24 ? `${n.name.slice(0, 23)}…` : n.name}
        </text>
      </g>
    )
  }
  const LEG: [string, string, boolean?][] = [
    ["member of", "#a6adc8"],
    ["granted through a group", SOURCE_COLOR.direct, true],
    ["direct grant", SOURCE_COLOR.direct],
    ["owner", OWNER],
    ["superadmin", SOURCE_COLOR.superadmin],
    ["no access (why: hover)", "#f38ba8", true],
    ["zPod runs on endpoint", "#585b70"],
  ]
  return (
    <div className="space-y-3 rounded-xl bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">Access map · {isGroup ? `group ${name}` : name}</span>
        <span className="text-xs text-muted-foreground">
          {isGroup ? "group → its grants (every member gets them) → endpoints → zPods" : "user → how (groups, direct, owner, superadmin) → endpoints → zPods"}
        </span>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} className="w-full min-w-[720px]" role="img" aria-label={`Access map of ${name}`}>
          {how.map((h) => (
            <path key={`u-${h.key}`} d={curve(pos.get("u")!, pos.get(h.key)!, "u", h.key)} stroke={h.key.startsWith("g:") ? "#a6adc8" : h.color} strokeWidth={1.5} fill="none" opacity={0.8} />
          ))}
          {links.map((l, i) => {
            const a = pos.get(l.from)
            const b = pos.get(l.to)
            return a && b ? <path key={i} d={curve(a, b, l.from, l.to)} stroke={l.color} strokeWidth={l.faint ? 1 : 1.75} strokeDasharray={l.dashed ? "5 4" : undefined} fill="none" opacity={l.faint ? 0.6 : 0.9} /> : null
          })}
          {graph.endpoints
            .filter((e) => !ep.has(e.id))
            .map((e) => (
              <path key={`deny-${e.id}`} d={curve(pos.get("u")!, pos.get(`e:${e.id}`)!, "u", `e:${e.id}`)} stroke="#f38ba8" strokeWidth={1.2} strokeDasharray="3 4" fill="none" opacity={0.6} />
            ))}
          {box(userNode)}
          {how.map(box)}
          {endpoints.map(box)}
          {zpods.map(box)}
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {LEG.map(([label, color, dashed]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="w-4" style={{ borderTop: `2px ${dashed ? "dashed" : "solid"} ${color}` }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

/** One user's or group's rights, each with its source, and why a user can't deploy where they can't */
export function CheckAccess({ graph }: { graph: AccessGraph }) {
  const [who, setWho] = useState<Who>(() => `u:${graph.users.find((u) => !u.superadmin)?.id ?? graph.users[0]?.id}`)
  const isGroup = who.startsWith("g:")
  const id = Number(who.slice(2))
  const group = isGroup ? graph.groups.find((g) => g.id === id) : undefined
  const user = isGroup ? undefined : graph.users.find((u) => u.id === id)
  const rights = useMemo(() => (isGroup ? groupRights(graph, id) : { endpoints: endpointRights(graph, id), zpods: zpodRights(graph, id) }), [graph, isGroup, id])
  const name = group?.name ?? user?.username
  if (!name) return <p className="text-sm text-muted-foreground">No user.</p>
  const ep = rights.endpoints
  const zp = rights.zpods
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <WhoSelect graph={graph} value={who} onChange={setWho} />
        {group && (
          <span className="text-xs text-muted-foreground">
            {group.user_ids.length
              ? `members: ${group.user_ids.map((uid) => graph.users.find((u) => u.id === uid)?.username ?? `#${uid}`).join(", ")}`
              : "no member: its grants reach nobody"}
          </span>
        )}
      </div>
      <AccessMap graph={graph} kind={isGroup ? "group" : "user"} id={id} ep={ep} zp={zp} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl bg-card p-4">
          <div className="font-semibold">{isGroup ? `Endpoints granted to group ${name}` : `Endpoints ${name} can deploy on`}</div>
          {graph.endpoints.map((e) => {
            const r = ep.get(e.id)
            return (
              <div key={e.id} className="grid grid-cols-[minmax(0,10rem)_5rem_minmax(0,1fr)] items-start gap-3 rounded-lg bg-[#1e1e2e] px-3 py-2 text-[13px]">
                <span className={cn("truncate font-semibold", !r && "text-muted-foreground")}>{e.name}</span>
                <span className="font-semibold">{r ? (r.sources.some((x) => x.kind === "superadmin") ? "all" : "user") : "—"}</span>
                {r ? (
                  <span className="text-muted-foreground">{isGroup ? "granted to the group" : r.sources.map(sourceLabel).join(", ")}</span>
                ) : (
                  <span className="text-[#f38ba8]">{isGroup ? "not granted" : whyNot(graph, id, e.id)}</span>
                )}
              </div>
            )
          })}
        </div>
        <div className="space-y-2 rounded-xl bg-card p-4">
          <div className="font-semibold">{isGroup ? `zPods granted to group ${name}` : `zPods ${name} can reach`}</div>
          {zp.size === 0 ? (
            <p className="text-xs text-muted-foreground">No zPod.</p>
          ) : (
            graph.zpods
              .filter((z) => zp.has(z.id))
              .map((z) => {
                const r = zp.get(z.id)!
                return (
                  <div key={z.id} className="grid grid-cols-[minmax(0,10rem)_5rem_minmax(0,1fr)] items-center gap-3 rounded-lg bg-[#1e1e2e] px-3 py-2 text-[13px]">
                    <Link to={`/zpods/${z.id}`} className="truncate font-semibold hover:underline">
                      {z.name}
                    </Link>
                    <span className="font-semibold" style={{ color: r.role === "OWNER" ? OWNER : undefined }}>
                      {r.role?.toLowerCase()}
                    </span>
                    <span className="text-muted-foreground">{isGroup ? "granted to the group" : r.role === "OWNER" ? "owner" : r.sources.map(sourceLabel).join(", ")}</span>
                  </div>
                )
              })
          )}
        </div>
      </div>
    </div>
  )
}
