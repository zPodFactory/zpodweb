import { describe, expect, it } from "vitest"
import { downloadRate, formatSpeed } from "./download"

describe("downloadRate", () => {
  it("averages the speed since the start and estimates what is left", () => {
    const r = downloadRate({
      download_bytes: 100 * 2 ** 20,
      download_expected_bytes: 300 * 2 ** 20,
      download_started_at: "2026-11-13T12:00:00",
      download_updated_at: "2026-11-13T12:00:10",
    })!
    expect(formatSpeed(r.speed!)).toBe("10.0 MB/s")
    expect(r.eta).toBe(20)
  })
  it("knows nothing before the first read", () => {
    expect(downloadRate({})).toBeNull()
    expect(downloadRate({ download_bytes: 0, download_started_at: "2026-11-13T12:00:00", download_updated_at: "2026-11-13T12:00:00" })!.speed).toBeNull()
  })
})
