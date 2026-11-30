import type { User, UserActivity } from "@/types"

export type UserFilter = "all" | "active" | "superadmins" | "never" | "quota"
export const USER_FILTERS: readonly UserFilter[] = ["all", "active", "superadmins", "never", "quota"]
const DAY = 86_400_000
export const USER_FILTER_LABELS: Record<UserFilter, string> = {
  all: "Users",
  active: "Active 30 d",
  superadmins: "Superadmins",
  never: "Never logged in",
  quota: "At quota",
}

/** A user with the activity figures the Users table sorts and filters on */
export function userRow(u: User, a: UserActivity | undefined, nowMs: number) {
  const last = u.last_connection_date ? Date.parse(u.last_connection_date.endsWith("Z") ? u.last_connection_date : `${u.last_connection_date}Z`) : null
  return {
    ...u,
    a,
    zpods_owned: a?.zpods ?? 0,
    footprint_mb: a?.mem_host_mb ?? 0,
    deploys_30d: a?.deploys_30d ?? 0,
    idle_days: last == null ? null : Math.floor((nowMs - last) / DAY),
    at_quota: !!a && a.quota > 0 && a.zpods >= a.quota,
  }
}
export type UserRow = ReturnType<typeof userRow>

export const matchesUser = (r: UserRow, f: UserFilter) =>
  f === "all" ||
  (f === "active" && r.idle_days != null && r.idle_days <= 30) ||
  (f === "superadmins" && r.superadmin) ||
  (f === "never" && r.idle_days == null) ||
  (f === "quota" && r.at_quota)
