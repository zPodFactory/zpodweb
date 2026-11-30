import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { usePreferencesStore } from "@/stores/preferences-store"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Copy text to clipboard with fallback for non-secure (HTTP) contexts */
export async function copyToClipboard(text: string): Promise<boolean> {
  // Try the modern API first (works on HTTPS / localhost)
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall through to legacy approach
    }
  }
  // Legacy fallback for plain HTTP
  try {
    const textarea = document.createElement("textarea")
    textarea.value = text
    textarea.style.position = "fixed"
    textarea.style.left = "-9999px"
    textarea.style.opacity = "0"
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand("copy")
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

/** Parse an API date string (naive UTC) into a proper Date.
 *  The API returns ISO timestamps without a timezone suffix,
 *  so we append "Z" to ensure correct UTC interpretation. */
function ensureUtc(date: string): Date {
  const s = date.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(date) ? date : date + "Z"
  return new Date(s)
}

/** The time zone dates are shown in (Preferences): the browser's, or UTC */
export function displayTimeZone(): string {
  return usePreferencesStore.getState().timeZone === "utc" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** Spread into Intl options so a date reads in the chosen time zone */
export function tzOption(): { timeZone: string } {
  return { timeZone: displayTimeZone() }
}

/** Format an API datetime to the user's date + time, in the chosen time zone. */
export function formatDateTime(date: string): string {
  return ensureUtc(date).toLocaleString(undefined, {
    ...tzOption(),
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  })
}

/** Format an API datetime to the user's local date only. */
export function formatDate(date: string): string {
  return ensureUtc(date).toLocaleDateString(undefined, {
    ...tzOption(),
    day: "2-digit", month: "2-digit", year: "numeric",
  })
}

/** Format the elapsed time since a given UTC date string as "Xh Ym Zs" */
export function formatElapsed(dateStr: string): string {
  const utcStr = dateStr.endsWith("Z") || dateStr.includes("+") ? dateStr : dateStr + "Z"
  const diff = Math.floor((Date.now() - new Date(utcStr).getTime()) / 1000)
  const h = Math.floor(diff / 3600)
  const m = Math.floor((diff % 3600) / 60)
  const s = diff % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
}

export function formatSpeed(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`
}

export function formatEta(seconds: number): string {
  if (seconds <= 0 || !isFinite(seconds)) return "--"
  if (seconds < 60) return `${Math.ceil(seconds)}s`
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60)
    const s = Math.ceil(seconds % 60)
    return `${m}m ${s}s`
  }
  const h = Math.floor(seconds / 3600)
  const m = Math.ceil((seconds % 3600) / 60)
  return `${h}h ${m}m`
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback for non-secure contexts (HTTP)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === "x" ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/** Extract a readable message from a zpodapi error response (`detail` string or 422 list) */
export function apiErrorDetail(err: unknown): string | undefined {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === "string") return detail
  if (Array.isArray(detail)) {
    return detail
      .map((d: { msg?: string; loc?: unknown[] }) =>
        d.loc ? `${d.loc[d.loc.length - 1]}: ${d.msg}` : d.msg
      )
      .join(", ")
  }
  return undefined
}
