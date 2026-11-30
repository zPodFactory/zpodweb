import { useEffect, useState } from "react"
import { useApi } from "@/hooks/use-api"

/** The factory's zpodfactory_zpod_old_days (any user can read it), 0 until read, on an older API
 *  without it, or when it isn't a whole number */
export function useZpodOldDays(): number {
  const { fetchSettingValue } = useApi()
  const [days, setDays] = useState(0)
  useEffect(() => {
    fetchSettingValue("zpodfactory_zpod_old_days")
      .then((v) => setDays(/^\d+$/.test(v ?? "") ? Number(v) : 0))
      .catch(() => setDays(0))
  }, [fetchSettingValue])
  return days
}
