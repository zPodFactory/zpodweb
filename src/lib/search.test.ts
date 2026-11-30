import { describe, expect, it } from "vitest"
import { buildIndex, search } from "./search"
import type { SearchSources } from "./search"

const zpod = {
  id: 7,
  name: "base9",
  domain: "base9.zpod.io",
  description: null,
  profile: "base9",
  networks: [{ id: 1, cidr: "10.60.8.0/24", name: "zpod", vlan_id: 0 }],
  components: [{ component: { component_uid: "esxi-9.1.1.0" }, hostname: "esxi11", fqdn: "esxi11.base9.zpod.io", ip: "10.60.8.11" }],
  permissions: [],
}

const sources = {
  zpods: [zpod],
  components: [{ component_uid: "vcsa-9.1.1.0", component_name: "vcsa", component_description: "vCenter", filename: "x.iso", library_name: "default", status: "ACTIVE" }],
  profiles: [{ name: "base9" }],
  libraries: [],
  endpoints: [],
  users: [],
  groups: [],
  settings: [],
} as unknown as SearchSources

describe("search", () => {
  const index = buildIndex(sources)
  it("finds a zPod by domain, ranked before the profile of the same name", () => {
    const r = search(index, "base9")
    expect(r[0]).toMatchObject({ kind: "zpod", to: "/zpods/7" })
    expect(r.map((x) => x.kind)).toContain("profile")
  })
  it("finds networks by CIDR and VMs by IP, opening the right tab", () => {
    expect(search(index, "10.60.8.0")[0]).toMatchObject({ kind: "network", to: "/zpods/7?tab=networks&network=10.60.8.0%2F24" })
    expect(search(index, "10.60.8.11")[0]).toMatchObject({ kind: "vm", to: "/zpods/7?tab=components" })
  })
  it("needs every word and finds library components", () => {
    expect(search(index, "vcenter vcsa")[0]).toMatchObject({ kind: "component", title: "vcsa-9.1.1.0" })
    expect(search(index, "vcenter nope")).toEqual([])
    expect(search(index, "  ")).toEqual([])
  })
})
