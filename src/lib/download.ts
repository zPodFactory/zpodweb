import { parseUtc } from "@/lib/stats"

export interface DownloadRate {
  /** bytes per second, averaged since the download started */
  speed: number | null
  /** seconds left at that speed */
  eta: number | null
  doneGb: number
  totalGb: number | null
}

/** A download in flight from what the engine records every 5 s: written, expected, started, read */
export function downloadRate(c: {
  download_bytes?: number | null
  download_expected_bytes?: number | null
  download_started_at?: string | null
  download_updated_at?: string | null
}): DownloadRate | null {
  if (c.download_bytes == null) return null
  const done = c.download_bytes
  const total = c.download_expected_bytes ?? null
  let speed: number | null = null
  if (c.download_started_at && c.download_updated_at) {
    const secs = (parseUtc(c.download_updated_at).getTime() - parseUtc(c.download_started_at).getTime()) / 1000
    if (secs > 0 && done > 0) speed = done / secs
  }
  const eta = speed && total && total > done ? (total - done) / speed : null
  return { speed, eta, doneGb: done / 2 ** 30, totalGb: total == null ? null : total / 2 ** 30 }
}

export function formatSpeed(bps: number): string {
  return bps >= 2 ** 20 ? `${(bps / 2 ** 20).toFixed(1)} MB/s` : `${Math.round(bps / 1024)} KB/s`
}
