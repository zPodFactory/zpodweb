import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, Search } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { filterByName } from "@/lib/name-filter"
import { flattenProfileItems } from "@/lib/profile-utils"
import { cn } from "@/lib/utils"
import type { Profile } from "@/types"

const scrollToOption = (list: HTMLElement | null, i: number) => list?.querySelector(`[data-index="${i}"]`)?.scrollIntoView({ block: "nearest" })

const components = (p: Profile) => {
  const n = flattenProfileItems(p.profile).length
  return `${n} component${n === 1 ? "" : "s"}`
}

/**
 * A profile picker with a search box, for a long list of profiles: type part of a name (several
 * words narrow it further), ↑↓ to move, ↵ to pick, Esc to close. Looks like the form's selects.
 */
export function ProfilePicker({ profiles, value, onChange }: { profiles: Profile[]; value: string; onChange: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const results = useMemo(() => filterByName(profiles, query, (p) => p.name), [profiles, query])
  const selected = profiles.find((p) => p.name === value)

  const openChange = (o: boolean) => {
    setOpen(o)
    if (o) {
      // a fresh search each time, starting on the profile already picked
      setQuery("")
      setActive(Math.max(0, profiles.findIndex((p) => p.name === value)))
    }
  }

  // follows ↑↓ while open; the first scroll, to the picked profile, waits for the list to mount (onOpenAutoFocus)
  useEffect(() => {
    if (open) scrollToOption(listRef.current, active)
  }, [active, open])

  const pick = (p: Profile | undefined) => {
    if (!p) return
    onChange(p.name)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      pick(results[active])
    }
  }

  return (
    // modal: the list scrolls with the wheel and the rest of the dialog waits while it is open
    <Popover open={open} onOpenChange={openChange} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listId}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          {selected ? (
            <span className="truncate">
              {selected.name} <span className="text-muted-foreground">({components(selected)})</span>
            </span>
          ) : (
            <span className="truncate text-muted-foreground">Select a profile</span>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[--radix-popover-trigger-width] p-0" onOpenAutoFocus={() => scrollToOption(listRef.current, active)}>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            placeholder={`Search ${profiles.length} profiles…`}
            aria-label="Search profiles"
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {results.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">{profiles.length ? `No profile matches “${query.trim()}”` : "No profiles yet"}</p>
          ) : (
            results.map((p, i) => (
              <div
                key={p.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={p.name === value}
                data-index={i}
                onMouseMove={() => setActive(i)}
                onClick={() => pick(p)}
                className={cn("relative flex cursor-default select-none items-center gap-3 rounded-sm py-1.5 pl-8 pr-2 text-sm", i === active && "bg-accent text-accent-foreground")}
              >
                {p.name === value && <Check className="absolute left-2 h-4 w-4" />}
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{components(p)}</span>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
