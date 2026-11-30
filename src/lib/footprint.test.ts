import { describe, expect, it } from "vitest"
import { itemDisks, profileFootprint } from "./footprint"
import type { ComponentFull, ProfileItem } from "@/types"

describe("itemDisks", () => {
  it("keeps the library's disks when the profile sets none", () => {
    expect(itemDisks(null, [20, 1024])).toEqual([20, 1024])
  })
  it("sizes disk 2 onward from the profile, keeping the OS disk", () => {
    expect(itemDisks([2048], [20, 1024])).toEqual([20, 2048])
    expect(itemDisks([100, 200], [40])).toEqual([40, 100, 200])
  })
  it("keeps library disks the profile leaves out", () => {
    expect(itemDisks([50], [10, 20, 30])).toEqual([10, 50, 30])
  })
  it("uses the profile's disks alone when the library knows none", () => {
    expect(itemDisks([100], null)).toEqual([100])
    expect(itemDisks(null, null)).toBeNull()
  })
})

describe("profileFootprint", () => {
  it("counts only zcore's filer disk from the profile, as zpodcore deploys it", () => {
    const zcore = { component_uid: "zcore-13.7", component_name: "zcore", default_sizing: { vcpu: 2, vmem: 4, vnics: 4, vdisks: [50, 1024], source: "ovf" } } as unknown as ComponentFull
    const item = { component_uid: "zcore-13.7", hostname: "zcore", vdisks: [2048, 99] } as unknown as ProfileItem
    expect(profileFootprint([item], new Map([["zcore-13.7", zcore]])).disk).toBe(50 + 2048)
    expect(profileFootprint([{ ...item, vdisks: null }], new Map([["zcore-13.7", zcore]])).disk).toBe(50 + 1024)
  })
  it("leaves nested components out of the totals, as the endpoint never runs them", () => {
    const esxi = { component_uid: "esxi-8", component_name: "esxi", component_isnested: false, default_sizing: { vcpu: 6, vmem: 48, vnics: 2, vdisks: [16], source: "ovf" } } as unknown as ComponentFull
    const nsx = { component_uid: "nsx-4", component_name: "nsx", component_isnested: true, default_sizing: { vcpu: 6, vmem: 24, vnics: 1, vdisks: [200], source: "ovf" } } as unknown as ComponentFull
    const vcsa = { component_uid: "vcsa-8", component_name: "vcsa", component_isnested: true, default_sizing: null } as unknown as ComponentFull
    const comps = new Map([esxi, nsx, vcsa].map((c) => [c.component_uid, c]))
    const items = ["esxi-8", "nsx-4", "vcsa-8"].map((uid) => ({ component_uid: uid, hostname: uid }) as unknown as ProfileItem)
    const f = profileFootprint(items, comps)
    expect([f.vms, f.vcpu, f.vmem, f.disk, f.partial]).toEqual([1, 6, 48, 16, false])
    expect(f.items.filter((i) => i.nested).map((i) => i.component_uid)).toEqual(["nsx-4", "vcsa-8"])
    // a profile item placing it on the endpoint counts it again
    expect(profileFootprint([items[0], { ...items[1], nested: false }], comps).vcpu).toBe(12)
  })
})
