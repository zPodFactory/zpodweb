import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { BookOpen, Box, Cpu, FileText, Layers, Network, Puzzle, Search, Server, Settings, UserCog, Users } from "lucide-react"
import { useApi } from "@/hooks/use-api"
import { useAuthStore } from "@/stores/auth-store"
import { buildIndex, search, type SearchItem, type SearchKind } from "@/lib/search"
import { cn } from "@/lib/utils"

const KIND: Record<SearchKind, { label: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string }> = {
  page: { label: "Page", icon: FileText, color: "#a6adc8" },
  zpod: { label: "zPod", icon: Server, color: "#cba6f7" },
  network: { label: "Network", icon: Network, color: "#b4befe" },
  vm: { label: "VM", icon: Cpu, color: "#94e2d5" },
  component: { label: "Component", icon: Puzzle, color: "#89b4fa" },
  profile: { label: "Profile", icon: Layers, color: "#f5c2e7" },
  library: { label: "Library", icon: BookOpen, color: "#fab387" },
  endpoint: { label: "Endpoint", icon: Box, color: "#a6e3a1" },
  user: { label: "User", icon: UserCog, color: "#f9e2af" },
  group: { label: "Group", icon: Users, color: "#f9e2af" },
  setting: { label: "Setting", icon: Settings, color: "#a6adc8" },
}

const STALE_MS = 60_000
const ok = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[])

/** Ctrl+K / ⌘K anywhere: find a zPod, network, VM, component, profile, library, endpoint, user,
 *  group, setting or page by any of its names, and open it */
export function CommandSearch() {
  const navigate = useNavigate()
  const superadmin = !!useAuthStore((s) => s.user?.superadmin)
  const { fetchZpods, fetchComponents, fetchProfiles, fetchLibraries, fetchEndpoints, fetchUsers, fetchPermissionGroups, fetchSettings } = useApi()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const [index, setIndex] = useState<SearchItem[]>([])
  const [loading, setLoading] = useState(false)
  const loadedAt = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    if (Date.now() - loadedAt.current < STALE_MS) return
    loadedAt.current = Date.now()
    setLoading(true)
    const [zpods, components, profiles, libraries, endpoints, users, groups, settings] = await Promise.all([
      ok(fetchZpods()),
      ok(fetchComponents()),
      ok(fetchProfiles()),
      ok(fetchLibraries()),
      ok(fetchEndpoints()),
      superadmin ? ok(fetchUsers()) : Promise.resolve([]),
      superadmin ? ok(fetchPermissionGroups()) : Promise.resolve([]),
      superadmin ? ok(fetchSettings()) : Promise.resolve([]),
    ])
    setIndex(buildIndex({ zpods, components, profiles, libraries, endpoints, users, groups, settings, superadmin }))
    setLoading(false)
  }, [fetchZpods, fetchComponents, fetchProfiles, fetchLibraries, fetchEndpoints, fetchUsers, fetchPermissionGroups, fetchSettings, superadmin])

  const show = useCallback(() => {
    setOpen(true)
    load()
  }, [load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (open) setOpen(false)
        else show()
      }
    }
    const onOpen = () => show()
    window.addEventListener("keydown", onKey)
    window.addEventListener("zpodweb:search", onOpen)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("zpodweb:search", onOpen)
    }
  }, [open, show])

  const results = useMemo(() => search(index, query), [index, query])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [active])

  const go = (it: SearchItem | undefined) => {
    if (!it) return
    setOpen(false)
    setQuery("")
    navigate(it.to)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      go(results[active])
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[12vh] z-50 w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-[#45475a] bg-[#181825] shadow-2xl shadow-black/50 outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <div className="flex items-center gap-2 border-b border-[#313244] px-4">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              placeholder="Search zPods, networks, VMs, components, profiles, endpoints…"
              aria-label="Search"
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded border border-[#45475a] px-1.5 py-0.5 text-[10px] text-muted-foreground">Esc</kbd>
          </div>
          <div ref={listRef} role="listbox" className="max-h-[60vh] overflow-y-auto p-1.5">
            {!query.trim() ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                {loading ? "Loading…" : `${index.length} items · a name, domain, CIDR, IP, hostname, component uid, …`}
              </p>
            ) : results.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">{loading ? "Loading…" : "Nothing found"}</p>
            ) : (
              results.map((it, i) => {
                const k = KIND[it.kind]
                const Icon = k.icon
                return (
                  <button
                    key={`${it.kind}:${it.to}:${it.title}`}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(it)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", i === active && "bg-[#313244]")}
                  >
                    <Icon className="h-4 w-4 shrink-0" style={{ color: k.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{it.title}</span>
                      {it.detail && <span className="block truncate text-xs text-muted-foreground">{it.detail}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{k.label}</span>
                  </button>
                )
              })
            )}
          </div>
          <div className="flex gap-4 border-t border-[#313244] px-4 py-2 text-[11px] text-muted-foreground">
            <span>↑↓ to move</span>
            <span>↵ to open</span>
            <span className="ml-auto">Ctrl K / ⌘K anywhere</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
