/** Where a zPod's allocated memory sits on the host, in MB, from one sample or one VM:
 *  active and idle consumed memory, what the host took back, and what was never backed. */
export interface MemorySplit {
  active: number
  idle: number
  balloon: number
  compressed: number
  swapped: number
  /** Guest memory the host backs once for several pages (transparent page sharing, zero pages included) */
  shared: number
  notBacked: number
}

export interface MemoryReading {
  vmem_mb: number
  mem_host_mb: number
  mem_guest_mb: number
  mem_balloon_mb?: number
  mem_swapped_mb?: number
  mem_compressed_mb?: number
  mem_tps_saved_mb?: number
}

export function reclaimedMb(r: { mem_balloon_mb?: number | null; mem_swapped_mb?: number | null; mem_compressed_mb?: number | null }): number {
  return (r.mem_balloon_mb ?? 0) + (r.mem_swapped_mb ?? 0) + (r.mem_compressed_mb ?? 0)
}

export function splitMemory(r: MemoryReading): MemorySplit {
  // active is an estimate sampled in the guest: it can read above consumed for a moment
  const active = Math.min(r.mem_guest_mb, r.mem_host_mb)
  const balloon = r.mem_balloon_mb ?? 0
  const compressed = r.mem_compressed_mb ?? 0
  const swapped = r.mem_swapped_mb ?? 0
  const shared = r.mem_tps_saved_mb ?? 0
  return {
    active,
    idle: r.mem_host_mb - active,
    balloon,
    compressed,
    swapped,
    shared,
    notBacked: Math.max(0, r.vmem_mb - r.mem_host_mb - balloon - compressed - swapped - shared),
  }
}

/** The stack order of the breakdown chart, bottom up, with its colours */
export const MEMORY_LAYERS: { key: keyof MemorySplit; label: string; color: string; opacity?: number }[] = [
  { key: "active", label: "active", color: "#94e2d5" },
  { key: "idle", label: "consumed, idle", color: "#94e2d5", opacity: 0.38 },
  { key: "balloon", label: "ballooned", color: "#f9e2af" },
  { key: "compressed", label: "compressed", color: "#fab387" },
  { key: "swapped", label: "swapped", color: "#f38ba8" },
  { key: "shared", label: "shared (TPS)", color: "#89b4fa" },
  { key: "notBacked", label: "not backed", color: "#585b70", opacity: 0.5 },
]
