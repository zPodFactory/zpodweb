import { afterEach, describe, expect, it } from "vitest"
import { usePreferencesStore } from "@/stores/preferences-store"
import { loadStatsRange, loadUsageRange } from "@/lib/stats"
import { displayTimeZone, formatDateTime } from "@/lib/utils"
import { timeAgo } from "@/lib/zpod-utils"

const initial = usePreferencesStore.getState()
afterEach(() => usePreferencesStore.setState(initial))

describe("preferences", () => {
  it("a fixed range wins over the one last used", () => {
    usePreferencesStore.setState({ statsRangeDefault: "7d", usageRangeDefault: "12m" })
    expect(loadStatsRange()).toBe("7d")
    expect(loadUsageRange()).toBe("12m")
  })

  it("UTC shows dates in UTC", () => {
    usePreferencesStore.setState({ timeZone: "utc" })
    expect(displayTimeZone()).toBe("UTC")
    expect(formatDateTime("2026-11-24T23:30:00")).toMatch(/24.*23:30:00/)
  })

  it("absolute times replace '2h ago' with the date and time", () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600_000).toISOString()
    expect(timeAgo(twoHoursAgo)).toBe("2h ago")
    usePreferencesStore.setState({ timeStyle: "absolute" })
    expect(timeAgo(twoHoursAgo)).toBe(formatDateTime(twoHoursAgo))
  })
})
