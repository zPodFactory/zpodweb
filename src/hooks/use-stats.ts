import { useCallback, useEffect, useState } from "react"
import { usePolling } from "@/hooks/use-polling"
import type { StatsRange } from "@/types"
import { displayTimeZone } from "@/lib/utils"

/** The API caches /stats for 60 s, so polling faster shows nothing new */
const STATS_REFRESH_SECONDS = 60

/**
 * One /stats answer for a range, refreshed every minute. `data` is only ever the answer for the
 * current range and `all` setting: while another one loads it is null, so a chart never mixes two.
 * `all` asks for the zPods and users the instance leaves out (include_excluded).
 */
export function useStats<T extends { range: StatsRange }>(
  fetcher: (range: StatsRange, tz: string, all?: boolean) => Promise<T>,
  range: StatsRange,
  enabled = true,
  all = false
) {
  const tz = displayTimeZone()
  const key = `${range}|${all}`
  const [state, setState] = useState<{ key: string; data: T } | null>(null)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    if (!enabled) return
    try {
      const data = await fetcher(range, tz, all)
      setState({ key: `${range}|${all}`, data })
      setError(false)
    } catch {
      setError(true)
    }
  }, [enabled, fetcher, range, tz, all])

  useEffect(() => {
    let cancelled = false
    if (!enabled) return
    fetcher(range, tz, all)
      .then((data) => {
        if (cancelled) return
        setState({ key: `${range}|${all}`, data })
        setError(false)
      })
      .catch(() => !cancelled && setError(true))
    return () => {
      cancelled = true
    }
  }, [enabled, fetcher, range, tz, all])
  usePolling(load, STATS_REFRESH_SECONDS)

  return { data: state?.key === key ? state.data : null, error, reload: load }
}
