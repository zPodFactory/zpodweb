import { describe, expect, it } from "vitest"
import { endpointRights, groupRights, impact, whyNot, zpodRights, type AccessGraph } from "./access"

const g: AccessGraph = {
  users: [
    { id: 1, username: "root", superadmin: true, status: "ENABLED" },
    { id: 2, username: "ann", superadmin: false, status: "ENABLED" },
    { id: 3, username: "bob", superadmin: false, status: "ENABLED" },
  ],
  groups: [
    { id: 10, name: "lab", user_ids: [2, 3] },
    { id: 11, name: "vcf", user_ids: [] },
  ],
  endpoints: [
    { id: 100, name: "lab", grants: [{ permission: "USER", user_ids: [2], group_ids: [10] }] },
    { id: 101, name: "lab2", grants: [{ permission: "USER", user_ids: [], group_ids: [11] }] },
  ],
  zpods: [{ id: 7, name: "base9", endpoint_id: 100, profile: "base9", status: "ACTIVE", grants: [{ permission: "OWNER", user_ids: [2], group_ids: [] }, { permission: "USER", user_ids: [], group_ids: [10] }] }],
}

describe("access", () => {
  it("collects every source of a right", () => {
    expect(endpointRights(g, 2).get(100)?.sources).toEqual([{ kind: "direct" }, { kind: "group", group: "lab" }])
    expect(endpointRights(g, 3).get(100)?.sources).toEqual([{ kind: "group", group: "lab" }])
    expect(endpointRights(g, 1).get(101)?.sources).toEqual([{ kind: "superadmin" }])
  })
  it("keeps the strongest zPod role", () => {
    expect(zpodRights(g, 2).get(7)?.role).toBe("OWNER")
    expect(zpodRights(g, 3).get(7)?.role).toBe("USER")
  })
  it("previews what removing a group or a member takes away", () => {
    expect(impact(g, 10)).toEqual([{ user: "bob", endpoints: ["lab"], zpods: ["base9"] }]) // ann keeps both directly
    expect(impact(g, 10, 2)).toEqual([])
  })
  it("lists only a group's own grants", () => {
    const lab = groupRights(g, 10)
    expect([...lab.endpoints.keys()]).toEqual([100])
    expect(lab.zpods.get(7)).toEqual({ sources: [{ kind: "group", group: "lab" }], role: "USER" })
    expect(groupRights(g, 11).zpods.size).toBe(0)
  })
  it("says why someone can't deploy", () => {
    expect(whyNot(g, 2, 100)).toBeNull()
    expect(whyNot(g, 3, 101)).toContain("granted to vcf")
  })
})
