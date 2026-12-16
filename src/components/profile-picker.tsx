import { SearchPicker } from "@/components/search-picker"
import { flattenProfileItems } from "@/lib/profile-utils"
import type { Profile } from "@/types"

const components = (p: Profile) => {
  const n = flattenProfileItems(p.profile).length
  return `${n} component${n === 1 ? "" : "s"}`
}

/** zPod create's profile field: a search picker over the profiles, each with its component count */
export function ProfilePicker({ profiles, value, onChange }: { profiles: Profile[]; value: string; onChange: (name: string) => void }) {
  const selected = profiles.find((p) => p.name === value)
  return (
    <SearchPicker
      options={profiles.map((p) => ({ value: p.name, label: p.name, hint: components(p) }))}
      value={value}
      onChange={onChange}
      display={
        selected && (
          <>
            {selected.name} <span className="text-muted-foreground">({components(selected)})</span>
          </>
        )
      }
      placeholder="Select a profile"
      noun="profile"
      ariaLabel="Profile"
    />
  )
}
