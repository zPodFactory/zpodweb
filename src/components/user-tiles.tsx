import { StatTile } from "@/components/stats/stat-tile"
import { matchesUser, USER_FILTER_LABELS, type UserFilter, type UserRow } from "@/lib/user-filters"

/** The five user tiles of the Access Overview: each opens the Users tab filtered */
export function UserTiles({ rows, allCaption, onPick }: { rows: UserRow[]; allCaption: string; onPick: (f: UserFilter) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {(
        [
          ["all", "#89b4fa", allCaption],
          ["active", "#a6e3a1", "connected in 30 days"],
          ["superadmins", "#cba6f7", "full access"],
          ["never", "#f9e2af", "cleanup candidates"],
          ["quota", "#fab387", "cannot create more zPods"],
        ] as const
      ).map(([key, color, caption]) => {
        const n = rows.filter((r) => matchesUser(r, key)).length
        return (
          <StatTile
            key={key}
            label={USER_FILTER_LABELS[key]}
            color={color}
            value={n}
            caption={caption}
            onClick={() => onPick(key)}
            bar={{ value: n, of: Math.max(1, rows.length) }}
          />
        )
      })}
    </div>
  )
}
