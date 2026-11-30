import { describe, expect, it } from "vitest"
import type { ComponentFull } from "@/types"
import { compareVersions, newerVersions } from "./versions"

const c = (name: string, version: string, status: string, library = "default", download_access = "open") =>
  ({ component_name: name, component_version: version, component_uid: `${name}-${version}`, status, library_name: library, download_access }) as ComponentFull

describe("versions", () => {
  it("compares numerically", () => {
    expect(compareVersions("9.0.10", "9.0.2")).toBeGreaterThan(0)
    expect(compareVersions("8.0u3j", "8.0u3i")).toBeGreaterThan(0)
  })
  it("offers the newest version of an enabled type only", () => {
    const comps = [c("esxi", "9.0.1", "ACTIVE"), c("esxi", "9.0.2", "INACTIVE"), c("esxi", "8.0", "INACTIVE"), c("nsx", "4.2", "INACTIVE"), c("vcsa", "9.0", "ACTIVE")]
    const n = newerVersions(comps, "default")
    expect(n.map((x) => `${x.name} ${x.current} → ${x.newer.component_version}`)).toEqual(["esxi 9.0.1 → 9.0.2"])
    expect(newerVersions(comps, "other")).toEqual([])
  })
  it("stops offering a version once it is enabled and downloading", () => {
    const enabling = { ...c("esxi", "9.0.2", "INACTIVE"), download_status: "SCHEDULED" } as ComponentFull
    expect(newerVersions([c("esxi", "9.0.1", "ACTIVE"), enabling], "default")).toEqual([])
  })
  it("skips versions the downloader cannot fetch", () => {
    const comps = [c("vcd", "10.6.1.2", "ACTIVE", "default", "unsupported"), c("vcd", "10.6.2", "INACTIVE", "default", "unsupported")]
    expect(newerVersions(comps, "default")).toEqual([])
    const more = [...comps, c("vcd", "10.6.3", "INACTIVE")]
    expect(newerVersions(more, "default").map((x) => x.newer.component_version)).toEqual(["10.6.3"])
  })
  it("offers a Broadcom depot version only when the download token is set (or not known)", () => {
    const comps = [c("esxi", "9.0.1", "ACTIVE"), c("esxi", "9.0.2", "INACTIVE", "default", "broadcom_token")]
    expect(newerVersions(comps, "default", false)).toEqual([])
    expect(newerVersions(comps, "default", true).map((x) => x.newer.component_version)).toEqual(["9.0.2"])
    expect(newerVersions(comps, "default", null).map((x) => x.newer.component_version)).toEqual(["9.0.2"])
  })
})
