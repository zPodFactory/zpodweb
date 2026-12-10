import { create } from "zustand"
import { compareVersions } from "@/lib/versions"

/**
 * The Prefect UI that runs the connected factory's flows: ZPODWEB_PREFECT_UI_URL at build time
 * (.env) when set, otherwise the URL the factory reports in /stats/about (prefect_ui_url, from its
 * ZPODENGINE_HOSTPORT), e.g. http://172.16.42.12:8060. Neither: no links. The Prefect UI has no
 * authentication and shows every zPod's runs, so the links are offered to superadmins only.
 */
const BUILD_URL = (import.meta.env.ZPODWEB_PREFECT_UI_URL as string | undefined) ?? ""

const clean = (url: string | null | undefined) => (url ?? "").trim().replace(/\/+$/, "")

/** The .env value wins over the factory's, as an override */
export function prefectBase(build: string | null | undefined, reported: string | null | undefined): string {
  return clean(build) || clean(reported)
}

/**
 * Prefect 3.8 made its new UI the default, served under /v2; the old one stays at the root, and
 * Prefect only redirects the bare root to the default, so a deep link without /v2 opens the old UI.
 */
const V2_DEFAULT_FROM = "3.8.0"

/**
 * Where the UI's pages live: /v2 under the base from Prefect 3.8 on, and when the version is not
 * known (every zpodcore since 0.8 ships 3.8); the base itself before 3.8, or when it already ends in /v2.
 */
export function prefectUiRoot(base: string, version: string | null | undefined): string {
  if (!base || base.endsWith("/v2")) return base
  const v = (version ?? "").trim()
  return !v || compareVersions(v, V2_DEFAULT_FROM) >= 0 ? `${base}/v2` : base
}

// every /stats/about answer sets it, so it follows the connected target
const useReported = create<{ url: string | null; version: string | null }>(() => ({ url: null, version: null }))

export function setReportedPrefectUi(url: string | null | undefined, version: string | null | undefined) {
  useReported.setState({ url: url ?? null, version: version ?? null })
}

/** The Prefect UI's dashboard and a flow run's page, each null when no Prefect UI is known */
export function usePrefectUi() {
  const root = prefectUiRoot(
    prefectBase(BUILD_URL, useReported((s) => s.url)),
    useReported((s) => s.version),
  )
  return {
    dashboard: root ? `${root}/dashboard` : null,
    run: (flowRunId: string | null | undefined) => (root && flowRunId ? `${root}/runs/flow-run/${encodeURIComponent(flowRunId)}` : null),
  }
}
