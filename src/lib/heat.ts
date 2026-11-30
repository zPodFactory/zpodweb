/** A value's place between the column's min and max as a colour, lighter to heavier:
 *  green, yellow, peach, red (Catppuccin). Equal values read as the lightest. */
export const HEAT_STOPS = ["#a6e3a1", "#f9e2af", "#fab387", "#f38ba8"]
const STOPS = HEAT_STOPS

export function heatColor(value: number | null | undefined, min: number, max: number): string | undefined {
  if (value == null || !Number.isFinite(value)) return undefined
  const t = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
  return STOPS[Math.min(STOPS.length - 1, Math.floor(t * STOPS.length))]
}

/** heatColor over a column: min and max taken from the values */
export function heatScale(values: (number | null | undefined)[]): (v: number | null | undefined) => string | undefined {
  const known = values.filter((v): v is number => v != null && Number.isFinite(v))
  const min = Math.min(...known)
  const max = Math.max(...known)
  return (v) => heatColor(v, min, max)
}

/** The library's free space as a colour: fine, then yellow under 100 GB, peach under 50, red under 25 */
export function freeSpaceColor(freeGb: number): string {
  return freeGb < 25 ? "#f38ba8" : freeGb < 50 ? "#fab387" : freeGb < 100 ? "#f9e2af" : "#a6e3a1"
}

const PROFILE_PALETTE = ["#89b4fa", "#f5c2e7", "#a6e3a1", "#fab387", "#f38ba8", "#cba6f7", "#94e2d5", "#f9e2af", "#74c7ec", "#b4befe", "#eba0ac", "#89dceb", "#f2cdcd", "#f5e0dc"]

/** A profile's colour from its name: the same wherever and in whatever order it shows */
export function profileColor(name: string): string {
  // FNV-1a: close names (base8, base9) land far apart
  let h = 0x811c9dc5
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return PROFILE_PALETTE[h % PROFILE_PALETTE.length]
}
