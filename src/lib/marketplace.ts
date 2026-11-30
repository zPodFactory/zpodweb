/** The zPod profile marketplace: a static catalog (zPodProfiles' index.json) read from the browser,
 *  and the rules that say whether this factory can import one of its profiles yet. */

import { extractComponentType } from "@/lib/component-colors"
import { flattenProfileItems } from "@/lib/profile-utils"
import { profileFootprint, type Footprint } from "@/lib/footprint"
import type { ComponentFull, Profile, ProfileItem } from "@/types"

/** The public catalog; a deployment overrides it with ZPODWEB_PROFILE_MARKETPLACE_URL, a browser in
 *  the marketplace's Catalog source dialog. */
export const PUBLIC_CATALOG_URL = "https://raw.githubusercontent.com/zPodFactory/zPodProfiles/main/"

export function defaultCatalogUrl(): string {
  return import.meta.env.ZPODWEB_PROFILE_MARKETPLACE_URL || PUBLIC_CATALOG_URL
}

/** A base URL ends with a slash so index.json and each profile's path resolve under it. */
export function normalizeCatalogUrl(url: string): string {
  const u = url.trim()
  return u.endsWith("/") ? u : `${u}/`
}

export type DownloadEngine = "https" | "customerconnect" | string

export interface CatalogCategory {
  id: string
  title: string
  description: string
}

export interface CatalogProfile {
  name: string
  title: string
  summary: string
  description: string
  author: string
  tags: string[]
  published: string
  updated?: string
  category: string
  path: string
  profile: (ProfileItem | ProfileItem[])[]
  /** Every component the profile uses, with its zPodLibrary download engine (null: not in it) */
  components: { uid: string; engine: DownloadEngine | null }[]
}

export interface Catalog {
  version: number
  library: string
  categories: CatalogCategory[]
  profiles: CatalogProfile[]
}

export async function fetchCatalog(baseUrl: string, signal?: AbortSignal): Promise<Catalog> {
  const url = `${normalizeCatalogUrl(baseUrl)}index.json`
  const timeout = AbortSignal.timeout(15000)
  let res: Response
  try {
    res = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-cache",
    })
  } catch (err) {
    if (signal?.aborted) throw err
    if (timeout.aborted) throw new Error(`${url} did not answer within 15 seconds.`)
    // The browser hides the cause of a failed fetch (refused, DNS, CORS) behind one TypeError
    throw new Error(
      `Could not reach ${url}: the server is down, not reachable from this browser, or does not send CORS headers.`
    )
  }
  if (!res.ok) throw new Error(`${url} answered ${res.status} ${res.statusText}.`)
  let data: Catalog
  try {
    data = (await res.json()) as Catalog
  } catch {
    throw new Error(`${url} is not JSON: check that the URL is the folder holding index.json.`)
  }
  if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.categories)) {
    throw new Error(`${url} is not a zPodProfiles index (no profiles or categories)`)
  }
  if (data.version !== 1) {
    throw new Error(`${url} has catalog version ${data.version}; this zpodweb reads version 1`)
  }
  return data
}

// ── Readiness ──────────────────────────────────────────────────────────────

export type ReadinessKind = "active" | "downloading" | "enable" | "upload" | "failed" | "missing"

export interface ComponentReadiness {
  uid: string
  kind: ReadinessKind
  /** The factory's component, when it has one */
  component?: ComponentFull
  /** Download progress, 0-100, while downloading with a known percentage */
  percent?: number
  /** One line for the user: what is wrong and what to do */
  detail: string
}

const IN_PROGRESS = new Set(["SCHEDULED", "VERIFYING_CHECKSUM", "DOWNLOAD_COMPLETED", "DOWNLOADING"])

const FAILURE_TEXT: Record<string, string> = {
  FAILED_CHECKSUM: "The downloaded file did not match its checksum",
  FAILED_AUTHENTICATION: "The download site refused the credentials",
  FAILED_NOT_ENTITLED: "The account is not entitled to this download",
  FAILED_UNKNOWN: "The download failed",
}

/** Where one component stands in this factory, and what the user can do about it. */
export function componentReadiness(
  uid: string,
  engine: DownloadEngine | null,
  components: ComponentFull[]
): ComponentReadiness {
  const matches = components.filter((c) => c.component_uid === uid)
  // Several libraries can ship the same uid: an active one wins, then one being downloaded
  const comp =
    matches.find((c) => c.status === "ACTIVE") ??
    matches.find((c) => isDownloading(c)) ??
    matches[0]

  if (!comp) {
    return {
      uid,
      kind: "missing",
      detail: engine
        ? "No library of this factory has it: resync the zPodLibrary library, or add one that ships it."
        : "Not in the public zPodLibrary: add the library that ships it, then enable or upload it.",
    }
  }
  if (comp.status === "ACTIVE") return { uid, kind: "active", component: comp, detail: "" }

  const ds = comp.download_status ?? ""
  if (ds.startsWith("FAILED")) {
    return {
      uid,
      kind: "failed",
      component: comp,
      detail: `${FAILURE_TEXT[ds] ?? "The download failed"}: upload ${comp.filename || "the file"} first, or retry Enable.`,
    }
  }
  if (isDownloading(comp)) {
    const pct = Number(ds)
    return {
      uid,
      kind: "downloading",
      component: comp,
      percent: ds !== "" && !isNaN(pct) ? pct : undefined,
      detail: ds === "VERIFYING_CHECKSUM" ? "Verifying the checksum." : "Import unlocks when the download completes.",
    }
  }
  if (engine === "https") {
    return { uid, kind: "enable", component: comp, detail: "Enable it and the factory downloads it." }
  }
  return {
    uid,
    kind: "upload",
    component: comp,
    detail:
      engine === "customerconnect"
        ? `Its download engine (customerconnect) no longer works: upload ${comp.filename || "the file"}.`
        : `The factory can't download it on its own: upload ${comp.filename || "the file"}.`,
  }
}

function isDownloading(c: ComponentFull): boolean {
  const ds = c.download_status ?? ""
  if (c.status === "ACTIVE" || ds === "" || ds.startsWith("FAILED")) return false
  return IN_PROGRESS.has(ds) || !isNaN(Number(ds))
}

export interface ProfileReadiness {
  components: ComponentReadiness[]
  ready: boolean
  counts: Record<ReadinessKind, number>
}

export function profileReadiness(p: CatalogProfile, components: ComponentFull[]): ProfileReadiness {
  const list = p.components.map((c) => componentReadiness(c.uid, c.engine, components))
  const counts: Record<ReadinessKind, number> = {
    active: 0, downloading: 0, enable: 0, upload: 0, failed: 0, missing: 0,
  }
  for (const r of list) counts[r.kind]++
  return { components: list, ready: counts.active === list.length, counts }
}

/** The badge a card shows: the most blocking state first. */
export function readinessBadge(r: ProfileReadiness): { kind: ReadinessKind; label: string } {
  const { counts: n } = r
  if (r.ready) return { kind: "active", label: "Ready to import" }
  if (n.missing) return { kind: "missing", label: `${n.missing} not in factory` }
  if (n.failed) return { kind: "failed", label: `${n.failed} failed` }
  if (n.upload) return { kind: "upload", label: `${n.upload} to upload` }
  if (n.enable) return { kind: "enable", label: `${n.enable} to enable` }
  return { kind: "downloading", label: "Downloading" }
}

/** Badge classes, Catppuccin like the rest of the app. */
export const READINESS_CLASSES: Record<ReadinessKind, string> = {
  active: "bg-[#a6e3a1]/15 text-[#a6e3a1] border-[#a6e3a1]/30",
  downloading: "bg-[#89b4fa]/15 text-[#89b4fa] border-[#89b4fa]/30",
  enable: "bg-[#74c7ec]/15 text-[#74c7ec] border-[#74c7ec]/30",
  upload: "bg-[#fab387]/15 text-[#fab387] border-[#fab387]/30",
  failed: "bg-[#f38ba8]/15 text-[#f38ba8] border-[#f38ba8]/30",
  missing: "bg-[#f38ba8]/15 text-[#f38ba8] border-[#f38ba8]/30",
}

export const READINESS_LABELS: Record<ReadinessKind, string> = {
  active: "Active",
  downloading: "Downloading",
  enable: "Can be enabled",
  upload: "Upload needed",
  failed: "Download failed",
  missing: "Not in this factory",
}

// ── Gallery helpers ────────────────────────────────────────────────────────

/** The catalog profile's size, as the Profiles page sizes a profile: its own overrides, else each
 *  component's library sizing */
export function footprint(p: CatalogProfile, components: ComponentFull[]): Footprint {
  return profileFootprint(flattenProfileItems(p.profile), new Map(components.map((c) => [c.component_uid, c])))
}

export type MarketplaceSort = "latest" | "updated" | "name" | "smallest" | "largest"

export const SORT_LABELS: Record<MarketplaceSort, string> = {
  latest: "Latest published",
  updated: "Recently updated",
  name: "Name A–Z",
  smallest: "Smallest first",
  largest: "Largest first",
}

const lastChange = (p: CatalogProfile) => p.updated ?? p.published

export function sortProfiles(list: CatalogProfile[], sort: MarketplaceSort, components: ComponentFull[]): CatalogProfile[] {
  const size = (p: CatalogProfile) => {
    const f = footprint(p, components)
    return f.vms * 1e6 + f.vmem
  }
  const cmp: Record<MarketplaceSort, (a: CatalogProfile, b: CatalogProfile) => number> = {
    latest: (a, b) => b.published.localeCompare(a.published) || a.title.localeCompare(b.title),
    updated: (a, b) => lastChange(b).localeCompare(lastChange(a)) || a.title.localeCompare(b.title),
    name: (a, b) => a.title.localeCompare(b.title),
    smallest: (a, b) => size(a) - size(b),
    largest: (a, b) => size(b) - size(a),
  }
  return [...list].sort(cmp[sort])
}

/** Every word of the query must appear in the title, name, summary, description, author, tags or
 *  component uids/types. */
export function matchesQuery(p: CatalogProfile, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = [
    p.title, p.name, p.summary, p.description, p.author, ...p.tags,
    ...p.components.flatMap((c) => [c.uid, extractComponentType(c.uid)]),
  ].join(" ").toLowerCase()
  return words.every((w) => haystack.includes(w))
}

/** Published in the last two weeks */
export function isNew(p: CatalogProfile, now = Date.now()): boolean {
  return now - Date.parse(p.published) <= 14 * 86_400_000
}

/** A free profile name: the catalog name, else name-2, name-3… */
export function freeProfileName(name: string, existing: Profile[]): string {
  const taken = new Set(existing.map((p) => p.name))
  if (!taken.has(name)) return name
  for (let i = 2; ; i++) if (!taken.has(`${name}-${i}`)) return `${name}-${i}`
}
