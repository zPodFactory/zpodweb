import type { ReactNode } from "react"
import { useSearchParams } from "react-router"

export interface PageTab<K extends string> {
  key: K
  label: ReactNode
}

/**
 * The tab picked in the URL (?tab=…), the first tab when there is none. Picking a tab pushes a
 * history entry, so a link opens on that tab and Back returns to the previous one.
 */
export function useTabParam<K extends string>(tabs: readonly PageTab<K>[]): [K, (tab: K) => void] {
  const [params, setParams] = useSearchParams()
  const first = tabs[0].key
  const wanted = params.get("tab")
  const tab = tabs.some((t) => t.key === wanted) ? (wanted as K) : first
  const setTab = (next: K) => {
    if (next === tab) return
    setParams(
      (p) => {
        const q = new URLSearchParams(p)
        if (next === first) q.delete("tab")
        else q.set("tab", next)
        return q
      },
      { preventScrollReset: true }
    )
  }
  return [tab, setTab]
}
