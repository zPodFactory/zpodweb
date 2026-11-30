import { describe, expect, it } from "vitest"
import { freeSpaceColor, heatColor, heatScale, profileColor } from "./heat"

describe("heat", () => {
  it("goes from green to red across the column", () => {
    expect(heatColor(0, 0, 100)).toBe("#a6e3a1")
    expect(heatColor(100, 0, 100)).toBe("#f38ba8")
    expect(heatColor(60, 0, 100)).toBe("#fab387")
  })
  it("reads equal values and unknowns calmly", () => {
    expect(heatColor(5, 5, 5)).toBe("#a6e3a1")
    expect(heatScale([null, 3])(null)).toBeUndefined()
  })
  it("colours free space by thresholds", () => {
    expect([200, 90, 40, 10].map(freeSpaceColor)).toEqual(["#a6e3a1", "#f9e2af", "#fab387", "#f38ba8"])
  })
})

describe("profile colours and room", () => {
  it("keeps a profile's colour whatever the order", () => {
    expect(profileColor("base9")).toBe(profileColor("base9"))
    expect(profileColor("base9")).not.toBe(profileColor("base8"))
  })
})
