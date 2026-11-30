import type { ComponentFull } from "@/types"

/** Version strings compared part by part, numbers as numbers: 9.0.10 > 9.0.2, 8.0u3j > 8.0u3i */
export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
}

/** Per component type enabled in a library, the newest version of it the library offers that isn't
 *  enabled yet: "esxi 9.0.1 → 9.0.2". Informative, not a push to reclaim the old one. */
/**
 * Whether enabling the component can download it: the downloader fetches https only (another
 * engine, e.g. customerconnect, fails as FAILED_UNSUPPORTED_ENGINE), and a Broadcom depot URL
 * needs the zpodfactory_broadcom_download_token setting. `tokenSet` null: not known (not a
 * superadmin), assumed set. Unknown access (no library JSON): assumed downloadable.
 */
export function isDownloadable(c: ComponentFull, tokenSet: boolean | null = null): boolean {
  if (c.download_access === "unsupported") return false
  if (c.download_access === "broadcom_token") return tokenSet !== false
  return true
}

const ENABLING = new Set(["SCHEDULED", "DOWNLOADING", "VERIFYING_CHECKSUM", "DOWNLOAD_COMPLETED"])

export function newerVersions(components: ComponentFull[], library: string, tokenSet: boolean | null = null): { name: string; current: string; newer: ComponentFull }[] {
  const mine = components.filter((c) => c.library_name === library && c.status !== "DELETED")
  const out: { name: string; current: string; newer: ComponentFull }[] = []
  for (const name of new Set(mine.filter((c) => c.status === "ACTIVE").map((c) => c.component_name))) {
    const versions = mine.filter((c) => c.component_name === name)
    const enabled = versions.filter((c) => c.status === "ACTIVE").sort((a, b) => compareVersions(b.component_version, a.component_version))[0]
    // only a version that can be fetched (https) or is already on disk is worth offering
    const newest = versions
      .filter((c) => c.status === "ACTIVE" || c.download_status === "COMPLETED" || isDownloadable(c, tokenSet))
      .sort((a, b) => compareVersions(b.component_version, a.component_version))[0]
    // enabled and still downloading: no longer an offer
    if (newest && enabled && newest.status !== "ACTIVE" && !ENABLING.has(newest.download_status ?? "") && compareVersions(newest.component_version, enabled.component_version) > 0)
      out.push({ name, current: enabled.component_version, newer: newest })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}
