import { create } from "zustand"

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

// every /stats/about answer sets it, so it follows the connected target
const useReported = create<{ url: string | null }>(() => ({ url: null }))

export function setReportedPrefectUi(url: string | null | undefined) {
  useReported.setState({ url: url ?? null })
}

/** The Prefect UI's dashboard and a flow run's page, each null when no Prefect UI is known */
export function usePrefectUi() {
  const base = prefectBase(BUILD_URL, useReported((s) => s.url))
  return {
    dashboard: base ? `${base}/dashboard` : null,
    run: (flowRunId: string | null | undefined) => (base && flowRunId ? `${base}/runs/flow-run/${encodeURIComponent(flowRunId)}` : null),
  }
}
