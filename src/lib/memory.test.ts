import { describe, expect, it } from "vitest"
import { reclaimedMb, splitMemory } from "./memory"

describe("splitMemory", () => {
  it("stacks to the allocated memory", () => {
    const s = splitMemory({ vmem_mb: 49152, mem_host_mb: 16487, mem_guest_mb: 3440, mem_swapped_mb: 4284, mem_compressed_mb: 793 })
    expect(s.active + s.idle).toBe(16487)
    expect(s.active + s.idle + s.balloon + s.compressed + s.swapped + s.notBacked).toBe(49152)
  })
  it("caps active at consumed and never goes negative", () => {
    const s = splitMemory({ vmem_mb: 1000, mem_host_mb: 500, mem_guest_mb: 900, mem_swapped_mb: 800 })
    expect(s.active).toBe(500)
    expect(s.idle).toBe(0)
    expect(s.notBacked).toBe(0)
  })
  it("takes what TPS shares out of not backed", () => {
    const s = splitMemory({ vmem_mb: 1000, mem_host_mb: 400, mem_guest_mb: 100, mem_balloon_mb: 50, mem_tps_saved_mb: 300 })
    expect(s.shared).toBe(300)
    expect(s.notBacked).toBe(250)
    expect(s.active + s.idle + s.balloon + s.compressed + s.swapped + s.shared + s.notBacked).toBe(1000)
  })
  it("reads old samples without reclaim fields", () => {
    expect(reclaimedMb({})).toBe(0)
    expect(splitMemory({ vmem_mb: 10, mem_host_mb: 4, mem_guest_mb: 1 }).notBacked).toBe(6)
  })
})
