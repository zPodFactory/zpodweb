import { describe, expect, it } from "vitest"
import { filterByName } from "./name-filter"

const profiles = ["base", "vcf-9.0-full", "vcf-5.2-mgmt", "nsx-lab", "Demo-Base"]
const find = (q: string) => filterByName(profiles, q, (p) => p)

describe("filterByName", () => {
  it("keeps every item for an empty or blank query", () => {
    expect(find("")).toEqual(profiles)
    expect(find("   ")).toEqual(profiles)
  })
  it("matches a part of the name, case ignored", () => {
    expect(find("BASE")).toEqual(["base", "Demo-Base"])
    expect(find("mgmt")).toEqual(["vcf-5.2-mgmt"])
  })
  it("needs every word of the query", () => {
    expect(find("vcf 9")).toEqual(["vcf-9.0-full"])
    expect(find("vcf lab")).toEqual([])
  })
  it("finds nothing when nothing matches", () => {
    expect(find("esxi")).toEqual([])
  })
})
