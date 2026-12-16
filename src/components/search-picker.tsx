import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Check, ChevronDown, Search } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { filterByName } from "@/lib/name-filter"
import { cn } from "@/lib/utils"

export interface PickerOption {
  value: string
  label: string
  /** Muted and right-aligned beside the label: "12 components" */
  hint?: ReactNode
  /** The heading it sits under ("Users", "Groups"): options of one group come together */
  group?: string
}

const scrollToOption = (list: HTMLElement | null, i: number) => list?.querySelector(`[data-index="${i}"]`)?.scrollIntoView({ block: "nearest" })

/**
 * A select with a search box, for a list too long to scroll through: type part of a label
 * (several words narrow it further), ↑↓ to move, ↵ to pick, Esc to close. Looks like the
 * app's selects, at the form's size or, compact, the toolbars'.
 */
export function SearchPicker({
  options,
  value,
  onChange,
  display,
  placeholder = "Select…",
  noun = "item",
  nouns = `${noun}s`,
  empty = `No ${nouns} yet`,
  compact = false,
  ariaLabel,
  className,
  optionClassName,
}: {
  options: PickerOption[]
  value: string
  onChange: (value: string) => void
  /** What the closed field shows for the value, the picked option's label otherwise */
  display?: ReactNode
  placeholder?: string
  /** "profile" for "No profile matches …" */
  noun?: string
  /** "profiles" for "Search 12 profiles…" */
  nouns?: string
  /** The list's text when there is nothing to pick */
  empty?: string
  /** The toolbars' size (h-8, text-xs, as wide as its value) instead of the form's */
  compact?: boolean
  ariaLabel?: string
  /** Extra classes for the closed field */
  className?: string
  /** Extra classes for each option of the list ("font-mono text-xs" for component uids) */
  optionClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const results = useMemo(() => filterByName(options, query, (o) => o.label), [options, query])
  const selected = options.find((o) => o.value === value)

  const openChange = (o: boolean) => {
    setOpen(o)
    if (o) {
      // a fresh search each time, starting on the option already picked
      setQuery("")
      setActive(Math.max(0, options.findIndex((x) => x.value === value)))
    }
  }

  // follows ↑↓ while open; the first scroll, to the picked option, waits for the list to mount (onOpenAutoFocus)
  useEffect(() => {
    if (open) scrollToOption(listRef.current, active)
  }, [active, open])

  const pick = (o: PickerOption | undefined) => {
    if (!o) return
    onChange(o.value)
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
    // modal: the list scrolls with the wheel inside a dialog, and the page waits while it is open
    <Popover open={open} onOpenChange={openChange} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listId}
          aria-label={ariaLabel}
          className={cn(
            "flex items-center justify-between gap-2 rounded-md border border-input bg-background ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
            compact ? "h-8 w-auto px-3 text-xs" : "h-10 w-full px-3 py-2 text-sm",
            className,
          )}
        >
          {(display ?? selected?.label) != null ? <span className="truncate">{display ?? selected?.label}</span> : <span className="truncate text-muted-foreground">{placeholder}</span>}
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn("p-0", compact ? "w-64 min-w-[--radix-popover-trigger-width]" : "w-[--radix-popover-trigger-width]")}
        onOpenAutoFocus={() => scrollToOption(listRef.current, active)}
      >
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
            placeholder={`Search ${options.length} ${options.length === 1 ? noun : nouns}…`}
            aria-label={`Search ${nouns}`}
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {results.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">{options.length ? `No ${noun} matches “${query.trim()}”` : empty}</p>
          ) : (
            results.map((o, i) => (
              <Fragment key={o.value}>
                {o.group && o.group !== results[i - 1]?.group && (
                  <div role="presentation" className={cn("py-1.5 pl-8 pr-2 text-sm font-semibold", i > 0 && "mt-1 border-t border-border pt-2")}>
                    {o.group}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  data-index={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={cn("relative flex cursor-default select-none items-center gap-3 rounded-sm py-1.5 pl-8 pr-2 text-sm", optionClassName, i === active && "bg-accent text-accent-foreground")}
                >
                  {o.value === value && <Check className="absolute left-2 h-4 w-4" />}
                  <span className="min-w-0 truncate">{o.label}</span>
                  {o.hint != null && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{o.hint}</span>}
                </div>
              </Fragment>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
