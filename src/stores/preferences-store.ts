import { create } from "zustand"
import { persist } from "zustand/middleware"

export type NetworksView = "table" | "topology"
export type NetworkGroupsOpen = Record<"zpod" | "zcore" | "user", boolean>
export type StorageView = "storages" | "layout"
export type ZpodsView = "table" | "list"
export type LandingPage = "/" | "/zpods" | "/metrics"
/** "last": the range last picked on the page; otherwise the range every visit starts on */
export type RangeDefault = "last" | "24h" | "7d" | "30d" | "12m"

interface PreferencesState {
  pollingInterval: number // seconds, 0 = disabled
  setPollingInterval: (seconds: number) => void
  // zPods page: the view it opens in (Preferences), the table or the list of rich rows; the page's
  // own Table/List toggle switches for that visit only
  zpodsView: ZpodsView
  setZpodsView: (view: ZpodsView) => void
  // Where a login lands when no page was asked for
  landingPage: LandingPage
  setLandingPage: (page: LandingPage) => void
  // Dashboard and Metrics ranges; the zPod and endpoint Usage ranges
  statsRangeDefault: RangeDefault
  setStatsRangeDefault: (r: RangeDefault) => void
  usageRangeDefault: RangeDefault
  setUsageRangeDefault: (r: RangeDefault) => void
  // Components page: Active or All, and versions grouped (a link's ?status= / ?library= wins)
  componentsShow: "ACTIVE" | "ALL"
  setComponentsShow: (v: "ACTIVE" | "ALL") => void
  componentsGrouped: boolean
  setComponentsGrouped: (v: boolean) => void
  // zPods page: every owner, or the signed-in user's (a link's ?owner= wins)
  zpodsOwner: "all" | "mine"
  setZpodsOwner: (v: "all" | "mine") => void
  // "2h ago" or the date and time; in the browser's time zone or UTC
  timeStyle: "relative" | "absolute"
  setTimeStyle: (v: "relative" | "absolute") => void
  timeZone: "browser" | "utc"
  setTimeZone: (v: "browser" | "utc") => void
  // zPod detail, Networks card: the last tab used and which kind groups are open
  networksView: NetworksView
  setNetworksView: (view: NetworksView) => void
  networkGroupsOpen: NetworkGroupsOpen
  setNetworkGroupOpen: (kind: keyof NetworkGroupsOpen, open: boolean) => void
  // zPod detail, Storage card: the last tab used and the storages whose folders are folded
  storageView: StorageView
  setStorageView: (view: StorageView) => void
  storagesFolded: Record<string, boolean>
  setStorageFolded: (name: string, folded: boolean) => void
  // Profile marketplace: this browser's catalog URL; null follows the deployment's default
  marketplaceUrl: string | null
  setMarketplaceUrl: (url: string | null) => void
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      pollingInterval: 5,
      setPollingInterval: (seconds) => set({ pollingInterval: seconds }),
      zpodsView: "table",
      setZpodsView: (view) => set({ zpodsView: view }),
      landingPage: "/",
      setLandingPage: (page) => set({ landingPage: page }),
      statsRangeDefault: "last",
      setStatsRangeDefault: (r) => set({ statsRangeDefault: r }),
      usageRangeDefault: "last",
      setUsageRangeDefault: (r) => set({ usageRangeDefault: r }),
      componentsShow: "ACTIVE",
      setComponentsShow: (v) => set({ componentsShow: v }),
      componentsGrouped: true,
      setComponentsGrouped: (v) => set({ componentsGrouped: v }),
      zpodsOwner: "all",
      setZpodsOwner: (v) => set({ zpodsOwner: v }),
      timeStyle: "relative",
      setTimeStyle: (v) => set({ timeStyle: v }),
      timeZone: "browser",
      setTimeZone: (v) => set({ timeZone: v }),
      networksView: "table",
      setNetworksView: (view) => set({ networksView: view }),
      // User networks are the ones acted on; the zPod's and zcore's own start folded.
      networkGroupsOpen: { zpod: false, zcore: false, user: true },
      setNetworkGroupOpen: (kind, open) =>
        set((s) => ({ networkGroupsOpen: { ...s.networkGroupsOpen, [kind]: open } })),
      storageView: "storages",
      setStorageView: (view) => set({ storageView: view }),
      // Every storage starts open; the folded ones are remembered by name.
      storagesFolded: {},
      setStorageFolded: (name, folded) =>
        set((s) => ({ storagesFolded: { ...s.storagesFolded, [name]: folded } })),
      marketplaceUrl: null,
      setMarketplaceUrl: (url) => set({ marketplaceUrl: url }),
    }),
    { name: "zpodweb-preferences" }
  )
)
