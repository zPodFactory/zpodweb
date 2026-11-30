import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { useApi } from "@/hooks/use-api"
import { usePolling } from "@/hooks/use-polling"
import { useAuthStore } from "@/stores/auth-store"
import { usePreferencesStore } from "@/stores/preferences-store"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ComponentUploadDialog } from "@/components/component-upload-dialog"
import { MarketplaceProfileDialog } from "@/components/marketplace-profile-dialog"
import { ProfileTopologyMini } from "@/components/profile-topology"
import { ProfileFootprint } from "@/components/profile-footprint"
import { IconTooltip } from "@/components/icon-tooltip"
import { toast } from "sonner"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  RotateCcw,
  Store,
  X,
} from "lucide-react"
import {
  defaultCatalogUrl,
  fetchCatalog,
  footprint,
  isNew,
  matchesQuery,
  normalizeCatalogUrl,
  profileReadiness,
  readinessBadge,
  READINESS_CLASSES,
  SORT_LABELS,
  sortProfiles,
  type Catalog,
  type CatalogProfile,
  type MarketplaceSort,
} from "@/lib/marketplace"
import { apiErrorDetail, cn } from "@/lib/utils"
import type { ComponentFull, Profile } from "@/types"

const SORTS = Object.keys(SORT_LABELS) as MarketplaceSort[]

function CatalogSourceDialog({
  open,
  onOpenChange,
  current,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string | null
  onSave: (url: string | null) => void
}) {
  const fallback = defaultCatalogUrl()
  const [value, setValue] = useState("")
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setValue(current ?? fallback)
  }
  let invalid: string | null = null
  try {
    const u = new URL(value.trim())
    if (u.protocol !== "http:" && u.protocol !== "https:") invalid = "Use an http:// or https:// URL."
  } catch {
    invalid = "Not a URL."
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Catalog source</DialogTitle>
          <DialogDescription>
            The folder that holds the catalog's <code className="font-mono">index.json</code>. Saved in this
            browser only.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="marketplace-source">Catalog URL</Label>
          <Input
            id="marketplace-source"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="font-mono text-sm"
            placeholder={fallback}
          />
          {invalid && value.trim() !== "" && <p className="text-xs text-[#f38ba8]">{invalid}</p>}
          <p className="text-xs text-muted-foreground">
            Default: <span className="font-mono break-all">{fallback}</span>
          </p>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="ghost"
            onClick={() => {
              onSave(null)
              onOpenChange(false)
            }}
          >
            Use default
          </Button>
          <Button
            disabled={!!invalid}
            onClick={() => {
              const url = normalizeCatalogUrl(value)
              onSave(url === normalizeCatalogUrl(fallback) ? null : url)
              onOpenChange(false)
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ProfileCard({
  profile,
  categoryTitle,
  components,
  inFactory,
  activeTags,
  onOpen,
  onTag,
}: {
  profile: CatalogProfile
  categoryTitle: string
  components: ComponentFull[]
  inFactory: boolean
  activeTags: string[]
  onOpen: () => void
  onTag: (tag: string) => void
}) {
  const badge = readinessBadge(profileReadiness(profile, components))
  const f = footprint(profile, components)
  return (
    // The title's button stretches over the whole card (its ::after), so a click anywhere opens the
    // profile, while the tags sit above it as buttons of their own (no button inside a button).
    <div className="group relative rounded-xl border bg-card overflow-hidden flex flex-col transition-colors hover:border-[#89b4fa]/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
      {/* The diagram takes the card's spare height (cards in a grid row stretch to the tallest), so
          a one-row diagram grows to match a two-row one and the text below lines up across the row */}
      <div className="flex-1 border-b flex flex-col">
        <ProfileTopologyMini steps={profile.profile} />
      </div>
      <div className="p-4 pb-2 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-tight group-hover:text-[#89b4fa] transition-colors">
            <button
              type="button"
              onClick={onOpen}
              className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {profile.title}
            </button>
          </h3>
          <div className="flex shrink-0 gap-1">
            {isNew(profile) && (
              <Badge variant="outline" className="text-[10px] uppercase tracking-wider border-[#a6e3a1]/40 text-[#a6e3a1]">
                New
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {categoryTitle}
            </Badge>
          </div>
        </div>
        <p className="text-xs text-muted-foreground/80">
          by {profile.author} · {profile.updated ? `updated ${profile.updated}` : profile.published}
        </p>
        {/* Always two lines tall, so a one-line summary doesn't shift the tags and the footer */}
        <p className="text-sm text-muted-foreground line-clamp-2 min-h-10">{profile.summary}</p>
        <div className="flex flex-wrap gap-1">
          {profile.tags.slice(0, 4).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTag(t)}
              data-hint={`Show the profiles tagged ${t}`}
              className={cn(
                "relative z-10 rounded-full border px-1.5 text-[10.5px] font-mono transition-colors hover:border-[#89b4fa]/60 hover:text-[#89b4fa]",
                activeTags.includes(t) ? "border-[#89b4fa]/60 bg-[#89b4fa]/15 text-foreground" : "text-muted-foreground"
              )}
            >
              #{t}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t px-4 py-2.5">
        <ProfileFootprint f={f} />
        {inFactory ? (
          <Badge variant="outline" className="shrink-0 gap-1 text-[11px] bg-[#cba6f7]/15 text-[#cba6f7] border-[#cba6f7]/30">
            <CheckCircle2 className="h-3 w-3" />
            In this factory
          </Badge>
        ) : (
          <Badge variant="outline" className={cn("shrink-0 text-[11px]", READINESS_CLASSES[badge.kind])}>
            {badge.label}
          </Badge>
        )}
      </div>
    </div>
  )
}

export function ProfileMarketplacePage() {
  const { fetchComponents, fetchProfiles, enableComponent, createProfile } = useApi()
  const navigate = useNavigate()
  const isSuperadmin = useAuthStore((s) => s.user?.superadmin ?? false)
  const storedUrl = usePreferencesStore((s) => s.marketplaceUrl)
  const setStoredUrl = usePreferencesStore((s) => s.setMarketplaceUrl)
  const catalogUrl = storedUrl ?? defaultCatalogUrl()

  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [components, setComponents] = useState<ComponentFull[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [sourceOpen, setSourceOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)

  // Filters live in the URL so a filtered gallery, or one open profile, can be linked to
  const [params, setParams] = useSearchParams()
  const q = params.get("q") ?? ""
  const cat = params.get("category") ?? "all"
  const tags = useMemo(() => (params.get("tags") ?? "").split(",").filter(Boolean), [params])
  const sort = (SORTS.includes(params.get("sort") as MarketplaceSort) ? params.get("sort") : "latest") as MarketplaceSort
  const readyOnly = params.get("ready") === "1"
  const openName = params.get("open")

  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value === null || value === "") next.delete(key)
          else next.set(key, value)
          return next
        },
        { replace: true }
      ),
    [setParams]
  )

  // The search box keeps its own state: a router navigation per keystroke is asynchronous, and an
  // input bound to the URL drops the characters typed while one is in flight. The URL follows
  // once typing pauses, so a search can still be linked to.
  const [query, setQuery] = useState(q)
  useEffect(() => {
    if (query === q) return
    const t = setTimeout(() => setParam("q", query), 300)
    return () => clearTimeout(t)
  }, [query, q, setParam])

  // Catalog: fetched from the browser, again when the source changes or on Refresh
  useEffect(() => {
    const ctrl = new AbortController()
    fetchCatalog(catalogUrl, ctrl.signal)
      .then((c) => {
        setCatalog(c)
        setCatalogError(null)
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return
        setCatalog(null)
        setCatalogError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCatalogLoading(false)
      })
    return () => ctrl.abort()
  }, [catalogUrl, reloadKey])

  const reloadCatalog = () => {
    setCatalogLoading(true)
    setReloadKey((k) => k + 1)
  }
  const saveSource = (url: string | null) => {
    if ((url ?? defaultCatalogUrl()) !== catalogUrl) setCatalogLoading(true)
    setStoredUrl(url)
  }

  const loadComponents = useCallback(() => {
    fetchComponents().then(setComponents).catch(() => {})
  }, [fetchComponents])
  const loadProfiles = useCallback(() => {
    fetchProfiles().then(setProfiles).catch(() => {})
  }, [fetchProfiles])
  useEffect(() => {
    loadComponents()
    loadProfiles()
  }, [loadComponents, loadProfiles])
  // Download progress matters while a profile is open: poll faster then
  usePolling(loadComponents, openName ? 3 : undefined)

  const categoryTitle = useCallback(
    (id: string) => catalog?.categories.find((c) => c.id === id)?.title ?? id,
    [catalog]
  )

  const all = useMemo(() => catalog?.profiles ?? [], [catalog])
  const topTags = useMemo(() => {
    const n = new Map<string, number>()
    for (const p of all) for (const t of p.tags) n.set(t, (n.get(t) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 16).map(([t]) => t)
  }, [all])

  const visible = useMemo(() => {
    const list = all.filter(
      (p) =>
        (cat === "all" || p.category === cat) &&
        tags.every((t) => p.tags.includes(t)) &&
        matchesQuery(p, query) &&
        (!readyOnly || profileReadiness(p, components).ready)
    )
    return sortProfiles(list, sort, components)
  }, [all, cat, tags, query, readyOnly, components, sort])

  // A search that the other filters hide entirely: how many it finds across the whole catalog
  const otherFilters = cat !== "all" || tags.length > 0 || readyOnly
  const matchesElsewhere = useMemo(
    () => (query.trim() && otherFilters ? all.filter((p) => matchesQuery(p, query)).length : 0),
    [all, query, otherFilters]
  )

  const filtered = query !== "" || otherFilters
  // The chip row: the selected tags first when the top 16 miss them (picked on a card), then the top 16
  const tagChips = useMemo(() => [...tags.filter((t) => !topTags.includes(t)), ...topTags], [tags, topTags])
  const openProfile = openName ? all.find((p) => p.name === openName) ?? null : null
  const existing = useMemo(() => new Set(profiles.map((p) => p.name)), [profiles])

  const toggleTag = (t: string) => {
    const next = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]
    setParam("tags", next.join(","))
  }
  const dropFilters = (keys: string[]) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const k of keys) next.delete(k)
        return next
      },
      { replace: true }
    )
  const clearFilters = () => {
    setQuery("")
    dropFilters(["q", "category", "tags", "ready"])
  }
  // Keep the search, drop what hides its results
  const searchEverywhere = () => dropFilters(["category", "tags", "ready"])
  // A tag clicked on a card or in an open profile: the gallery of that tag alone
  const showTag = (tag: string) => {
    setQuery("")
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const k of ["q", "category", "ready", "open"]) next.delete(k)
        next.set("tags", tag)
        return next
      },
      { replace: true }
    )
  }

  const handleEnable = async (list: ComponentFull[]) => {
    const failed: string[] = []
    for (const c of list) {
      try {
        await enableComponent(c.id)
      } catch (err) {
        failed.push(`${c.component_uid}${apiErrorDetail(err) ? ` (${apiErrorDetail(err)})` : ""}`)
      }
    }
    const ok = list.length - failed.length
    if (ok > 0) {
      toast.success(`Enabling ${ok} component${ok > 1 ? "s" : ""}`, {
        description: "The factory is downloading them; progress shows here.",
      })
    }
    if (failed.length > 0) toast.error("Some components could not be enabled", { description: failed.join(", ") })
    loadComponents()
  }

  const handleImport = async (name: string, p: CatalogProfile): Promise<boolean> => {
    try {
      await createProfile({ name, profile: p.profile })
      toast.success(`Profile "${name}" imported`, {
        action: { label: "Open profile", onClick: () => navigate(`/profiles?profile=${encodeURIComponent(name)}`) },
      })
      loadProfiles()
      return true
    } catch (err) {
      toast.error(`Failed to import "${name}"`, { description: apiErrorDetail(err) })
      return false
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <Link to="/profiles" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Profiles
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Store className="h-6 w-6 text-[#89b4fa]" />
            <h1 className="text-2xl font-bold tracking-tight">Profile Marketplace</h1>
            {catalog && <Badge variant="outline">{catalog.profiles.length} profiles</Badge>}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden md:inline text-xs font-mono text-muted-foreground truncate max-w-[340px]" data-hint={catalogUrl}>
              {catalogUrl}
            </span>
            <IconTooltip label="Refresh the catalog">
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                onClick={reloadCatalog}
                disabled={catalogLoading}
                aria-label="Refresh the catalog"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", catalogLoading && "animate-spin")} />
              </Button>
            </IconTooltip>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setSourceOpen(true)}>
              <Settings2 className="h-3.5 w-3.5" />
              Catalog source
            </Button>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search profiles, tags, components…"
              className="pl-8"
              aria-label="Search profiles"
            />
          </div>
          <div className="flex flex-wrap rounded-md border bg-card p-0.5" role="group" aria-label="Category">
            {[{ id: "all", title: "All" }, ...(catalog?.categories ?? [])].map((c) => {
              const n = c.id === "all" ? all.length : all.filter((p) => p.category === c.id).length
              const active = cat === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setParam("category", c.id === "all" ? null : c.id)}
                  className={cn(
                    "rounded px-3 py-1 text-sm transition-colors",
                    active ? "bg-[#89b4fa]/15 text-foreground font-medium" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {c.title}
                  <span className="ml-1 font-mono text-[11px] text-muted-foreground">{n}</span>
                </button>
              )
            })}
          </div>
          <Select value={sort} onValueChange={(v) => setParam("sort", v === "latest" ? null : v)}>
            <SelectTrigger className="w-[180px]" aria-label="Sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((s) => (
                <SelectItem key={s} value={s}>
                  {SORT_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <Switch checked={readyOnly} onCheckedChange={(v) => setParam("ready", v ? "1" : null)} />
            Ready to import
          </label>
          <Button
            size="sm"
            variant="outline"
            className={cn("gap-1.5", filtered && "border-[#89b4fa]/50 text-foreground hover:bg-[#89b4fa]/10")}
            onClick={clearFilters}
            disabled={!filtered}
            data-hint="Clear the search, category, tags and ready filter"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </Button>
        </div>
        {tagChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tags">
            {tagChips.map((t) => {
              const on = tags.includes(t)
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleTag(t)}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-xs font-mono transition-colors",
                    on ? "border-[#89b4fa]/60 bg-[#89b4fa]/15 text-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  #{t}
                  {on && <X className="ml-1 inline h-3 w-3 align-[-2px]" />}
                </button>
              )
            })}
            {tags.length > 0 && (
              <button
                type="button"
                onClick={() => setParam("tags", null)}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
                Clear {tags.length > 1 ? `${tags.length} tags` : "tag"}
              </button>
            )}
          </div>
        )}
        {catalog && (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>
              {visible.length} of {all.length} profiles
            </span>
          </div>
        )}
      </div>

      {/* Gallery */}
      {catalogLoading && !catalog ? (
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : catalogError ? (
        <Card>
          <CardContent className="py-10 flex flex-col items-center gap-3 text-center">
            <AlertTriangle className="h-8 w-8 text-[#fab387]" />
            <div className="space-y-1">
              <p className="font-medium">The catalog could not be loaded</p>
              <p className="text-sm text-muted-foreground max-w-xl break-words">{catalogError}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={reloadCatalog} disabled={catalogLoading}>
                {catalogLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Retry
              </Button>
              <Button size="sm" onClick={() => setSourceOpen(true)}>
                Change catalog source
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center space-y-3">
            {matchesElsewhere > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">
                  "{query.trim()}" matches {matchesElsewhere} profile{matchesElsewhere > 1 ? "s" : ""}, but the
                  category, tag or ready filters hide {matchesElsewhere > 1 ? "them" : "it"}.
                </p>
                <Button size="sm" onClick={searchEverywhere}>
                  Search all profiles
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {query.trim() ? `No profile matches "${query.trim()}".` : "No profile matches these filters."}
                </p>
                {filtered && (
                  <Button size="sm" variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {visible.map((p) => (
            <ProfileCard
              key={p.name}
              profile={p}
              categoryTitle={categoryTitle(p.category)}
              components={components}
              inFactory={existing.has(p.name)}
              activeTags={tags}
              onOpen={() => setParam("open", p.name)}
              onTag={showTag}
            />
          ))}
        </div>
      )}

      <MarketplaceProfileDialog
        profile={openProfile}
        catalogUrl={catalogUrl}
        categoryTitle={openProfile ? categoryTitle(openProfile.category) : ""}
        components={components}
        existingProfiles={profiles}
        isSuperadmin={isSuperadmin}
        onOpenChange={(open) => {
          if (!open) setParam("open", null)
        }}
        onEnable={handleEnable}
        onUpload={() => setUploadOpen(true)}
        onImport={handleImport}
        onTag={showTag}
      />
      <ComponentUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} onUploadComplete={loadComponents} />
      <CatalogSourceDialog open={sourceOpen} onOpenChange={setSourceOpen} current={storedUrl} onSave={saveSource} />
    </div>
  )
}
