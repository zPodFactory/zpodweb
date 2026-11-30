import { useState } from "react"
import { Link } from "react-router"
import { Loader2, Search, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { useApi } from "@/hooks/use-api"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ConfirmationDialog } from "@/components/confirmation-dialog"
import { WhoSelect } from "@/components/access-views"
import { endpointRights, sourceLabel, zpodRights, type AccessGraph, type AccessGrant } from "@/lib/access"
import { apiErrorDetail, cn } from "@/lib/utils"
import type { ZpodPermission } from "@/types"

const ROLES: ZpodPermission[] = ["USER", "ADMIN", "OWNER"]
const ROLE_COLOR: Record<string, string> = { OWNER: "#f9e2af", ADMIN: "#fab387", USER: "#94e2d5" }

/** The permissions holding this user or group directly (not through a group) */
const directIn = (grants: AccessGrant[], isGroup: boolean, id: number) =>
  grants.filter((g) => (isGroup ? g.group_ids : g.user_ids).includes(id)).map((g) => g.permission)

/**
 * Grants, edited from one user's or group's side: an endpoint switch (deploy on it) and a zPod role
 * (none, user, admin, owner) per row. Only direct grants are edited; what comes through a group or
 * superadmin is shown beside them, read-only.
 */
export function AccessGrants({ graph, onChanged }: { graph: AccessGraph; onChanged: () => void }) {
  const api = useApi()
  const [who, setWho] = useState(() => `u:${graph.users.find((u) => !u.superadmin)?.id ?? graph.users[0]?.id}`)
  const [busy, setBusy] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [endpoint, setEndpoint] = useState("ALL")
  const [lastOwner, setLastOwner] = useState<{ zpodId: number; role: ZpodPermission | null } | null>(null)

  const isGroup = who.startsWith("g:")
  const id = Number(who.slice(2))
  const user = isGroup ? undefined : graph.users.find((u) => u.id === id)
  const group = isGroup ? graph.groups.find((g) => g.id === id) : undefined
  const name = group?.name ?? user?.username
  if (!name) return <p className="text-sm text-muted-foreground">No user.</p>
  const label = isGroup ? `group ${name}` : name
  const payloadU = { user_id: id }
  const payloadG = { group_id: id }
  // What a user also holds another way (groups, superadmin): context beside each switch
  const effE = isGroup ? null : endpointRights(graph, id)
  const effZ = isGroup ? null : zpodRights(graph, id)

  const run = async (key: string, what: string, fn: () => Promise<void>) => {
    setBusy(key)
    try {
      await fn()
      toast.success(what)
      onChanged()
    } catch (err) {
      toast.error(`Could not change the grant`, { description: apiErrorDetail(err) })
    } finally {
      setBusy(null)
    }
  }

  const setEndpointGrant = (eId: number, eName: string, on: boolean) =>
    run(`e${eId}`, on ? `${label} can deploy on ${eName}` : `${eName} revoked from ${label}`, () =>
      on
        ? isGroup
          ? api.addEndpointPermissionGroup(eId, "USER", payloadG)
          : api.addEndpointPermissionUser(eId, "USER", payloadU)
        : isGroup
          ? api.removeEndpointPermissionGroup(eId, "USER", payloadG)
          : api.removeEndpointPermissionUser(eId, "USER", payloadU),
    )

  const setZpodRole = (zpodId: number, role: ZpodPermission | null) => {
    const z = graph.zpods.find((x) => x.id === zpodId)!
    const current = directIn(z.grants, isGroup, id) as ZpodPermission[]
    const add = (p: ZpodPermission) => (isGroup ? api.addZpodPermissionGroup(zpodId, p, payloadG) : api.addZpodPermissionUser(zpodId, p, payloadU))
    const remove = (p: ZpodPermission) => (isGroup ? api.removeZpodPermissionGroup(zpodId, p, payloadG) : api.removeZpodPermissionUser(zpodId, p, payloadU))
    return run(`z${zpodId}`, role ? `${label} is ${role.toLowerCase()} of ${z.name}` : `${label} removed from ${z.name}`, async () => {
      // Add before removing, so a zPod is never left without the role being moved
      if (role && !current.includes(role)) await add(role)
      for (const p of current) if (p !== role) await remove(p)
    })
  }

  // Taking away the only owner leaves a zPod nobody but superadmins can manage: ask first
  const askZpodRole = (zpodId: number, role: ZpodPermission | null) => {
    const z = graph.zpods.find((x) => x.id === zpodId)!
    const owners = z.grants.filter((g) => g.permission === "OWNER").reduce((n, g) => n + g.user_ids.length + g.group_ids.length, 0)
    const isOwner = directIn(z.grants, isGroup, id).includes("OWNER")
    if (isOwner && role !== "OWNER" && owners === 1) setLastOwner({ zpodId, role })
    else void setZpodRole(zpodId, role)
  }

  const q = query.trim().toLowerCase()
  const zpods = graph.zpods.filter((z) => (endpoint === "ALL" || String(z.endpoint_id) === endpoint) && (!q || z.name.toLowerCase().includes(q)))
  const epName = (eid: number | null) => graph.endpoints.find((e) => e.id === eid)?.name ?? "—"
  const lastOwnerZpod = lastOwner ? graph.zpods.find((z) => z.id === lastOwner.zpodId) : undefined

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <WhoSelect graph={graph} value={who} onChange={setWho} />
        <span className="text-xs text-muted-foreground">
          {user?.superadmin ? (
            <span className="inline-flex items-center gap-1 text-[#cba6f7]">
              <ShieldCheck className="h-3.5 w-3.5" /> superadmin: reaches everything whatever is set here
            </span>
          ) : group ? (
            group.user_ids.length ? (
              `every member gets these: ${group.user_ids.map((uid) => graph.users.find((u) => u.id === uid)?.username ?? `#${uid}`).join(", ")}`
            ) : (
              "no member yet: these grants reach nobody"
            )
          ) : (
            "direct grants; access through a group is shown, and changed on the group"
          )}
        </span>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="space-y-2 rounded-xl bg-card p-4" aria-labelledby="grants-endpoints">
          <h3 id="grants-endpoints" className="font-semibold">
            Endpoints <span className="text-xs font-normal text-muted-foreground">deploy on it</span>
          </h3>
          {graph.endpoints.map((e) => {
            const on = directIn(e.grants, isGroup, id).includes("USER")
            const other = effE?.get(e.id)?.sources.filter((s) => s.kind !== "direct") ?? []
            return (
              <div key={e.id} className="flex items-center gap-3 rounded-lg bg-[#1e1e2e] px-3 py-2 text-[13px]">
                <Link to={`/endpoints/${e.id}?tab=permissions`} className="min-w-0 flex-1 truncate font-semibold hover:underline">
                  {e.name}
                </Link>
                {other.length > 0 && <span className="truncate text-[11px] text-muted-foreground">also {other.map(sourceLabel).join(", ")}</span>}
                {busy === `e${e.id}` && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                <Switch checked={on} disabled={busy !== null} onCheckedChange={(v) => setEndpointGrant(e.id, e.name, v)} aria-label={`${label} can deploy on ${e.name}`} />
              </div>
            )
          })}
        </section>

        <section className="space-y-2 rounded-xl bg-card p-4" aria-labelledby="grants-zpods">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="grants-zpods" className="mr-auto font-semibold">
              zPods <span className="text-xs font-normal text-muted-foreground">role held</span>
            </h3>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter zPods" className="h-8 w-40 pl-7 text-xs" aria-label="Filter zPods" />
            </div>
            <Select value={endpoint} onValueChange={setEndpoint}>
              <SelectTrigger className="h-8 w-auto text-xs" aria-label="Endpoint">
                <SelectValue>{endpoint === "ALL" ? "All endpoints" : epName(Number(endpoint))}</SelectValue>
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
          </div>
          {zpods.length === 0 && <p className="text-xs text-muted-foreground">No zPod matches.</p>}
          {zpods.map((z) => {
            const held = directIn(z.grants, isGroup, id)
            const role = ROLES.filter((r) => held.includes(r)).at(-1) ?? null
            const other = effZ?.get(z.id)?.sources.filter((s) => s.kind === "group") ?? []
            const options: (ZpodPermission | null)[] = [null, ...ROLES]
            return (
              <div key={z.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-[#1e1e2e] px-3 py-2 text-[13px]">
                <div className="min-w-0 flex-1">
                  <Link to={`/zpods/${z.id}`} className="block truncate font-semibold hover:underline">
                    {z.name}
                  </Link>
                  <span className="text-[11px] text-muted-foreground">
                    {epName(z.endpoint_id)}
                    {other.length > 0 && ` · also ${other.map(sourceLabel).join(", ")}`}
                  </span>
                </div>
                {busy === `z${z.id}` && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                <div role="radiogroup" aria-label={`${label}'s role on ${z.name}`} className="inline-flex overflow-hidden rounded-md border text-[11px]">
                  {options.map((r) => {
                    const active = r === role
                    return (
                      <button
                        key={r ?? "none"}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={busy !== null}
                        onClick={() => !active && askZpodRole(z.id, r)}
                        className={cn("border-l px-2.5 py-1 first:border-l-0 disabled:opacity-50", active ? "font-semibold" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                        style={active && r ? { color: ROLE_COLOR[r], backgroundColor: `${ROLE_COLOR[r]}22` } : active ? { backgroundColor: "hsl(var(--muted))" } : undefined}
                      >
                        {r ? r.toLowerCase() : "none"}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </section>
      </div>

      <ConfirmationDialog
        open={lastOwner !== null}
        onOpenChange={(o) => !o && setLastOwner(null)}
        title="Remove the only owner?"
        description={`${label} is the only owner of ${lastOwnerZpod?.name ?? "this zPod"}. Without an owner, only superadmins can manage or destroy it.`}
        confirmText={lastOwner?.role ? `Make ${lastOwner.role.toLowerCase()}` : "Remove"}
        destructive
        loading={false}
        onConfirm={() => {
          if (lastOwner) void setZpodRole(lastOwner.zpodId, lastOwner.role)
          setLastOwner(null)
        }}
      />
    </div>
  )
}
