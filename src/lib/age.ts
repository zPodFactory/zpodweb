import { HEAT_STOPS } from "@/lib/heat"
import { parseUtc } from "@/lib/stats"

/** Whole days since a date, measured from `now` (passed in, so rendering stays pure) */
export function ageDays(since: string, now: number): number {
  return Math.max(0, Math.floor((now - parseUtc(since).getTime()) / 86_400_000))
}

/** A zPod's age on the heat scale up to the factory's zpodfactory_zpod_old_days: green on day 1,
 *  through yellow and peach, red from that many days on; 0 (the default) leaves every age in the
 *  normal colour */
export function ageColor(days: number, oldDays: number): string | undefined {
  if (!(oldDays > 0)) return undefined
  const [green, yellow, peach, red] = HEAT_STOPS
  if (days >= oldDays) return red
  // green, yellow and peach share days 1 to oldDays - 1 in thirds: red only once it is old
  const band = oldDays > 1 ? Math.floor(((Math.max(1, days) - 1) * 3) / (oldDays - 1)) : 0
  return [green, yellow, peach][Math.min(2, band)]
}

export function ageText(days: number): string {
  return days < 1 ? "today" : `${days}d`
}
