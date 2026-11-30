import { useEffect, useState } from "react"
import { useApi } from "@/hooks/use-api"
import { useAuthStore } from "@/stores/auth-store"

/**
 * Whether zpodfactory_broadcom_download_token is set (Broadcom depot downloads need it).
 * Read from the settings, which only superadmins can list; null for others (unknown).
 */
export function useBroadcomToken(): boolean | null {
  const { fetchSettings } = useApi()
  const superadmin = !!useAuthStore((s) => s.user?.superadmin)
  const [set, setSet] = useState<boolean | null>(null)
  useEffect(() => {
    if (!superadmin) return
    fetchSettings()
      .then((all) => setSet(!!all.find((s) => s.name === "zpodfactory_broadcom_download_token")?.value))
      .catch(() => {})
  }, [fetchSettings, superadmin])
  return set
}
