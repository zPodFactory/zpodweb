import { describe, expect, it } from "vitest"
import { ageColor, ageDays, ageText } from "./age"

describe("age", () => {
  it("counts whole days", () => {
    const now = Date.parse("2026-11-13T12:00:00Z")
    expect(ageDays("2026-11-13T00:00:00", now)).toBe(0)
    expect(ageDays("2026-10-30T11:00:00", now)).toBe(14)
    expect(ageText(0)).toBe("today")
  })
  it("runs green to red from day 1 to the old-zPod days, red beyond", () => {
    const at = (d: number) => ageColor(d, 30)
    expect([0, 1, 10].map(at)).toEqual(Array(3).fill("#a6e3a1"))
    expect([11, 20].map(at)).toEqual(Array(2).fill("#f9e2af"))
    expect([21, 29].map(at)).toEqual(Array(2).fill("#fab387"))
    expect([30, 400].map(at)).toEqual(Array(2).fill("#f38ba8"))
    expect([0, 1].map((d) => ageColor(d, 1))).toEqual(["#a6e3a1", "#f38ba8"])
  })
  it("never colours an age when the setting is 0 or unreadable", () => {
    expect([0, 30, 400].map((d) => ageColor(d, 0))).toEqual([undefined, undefined, undefined])
    expect(ageColor(400, Number.NaN)).toBeUndefined()
  })
})
