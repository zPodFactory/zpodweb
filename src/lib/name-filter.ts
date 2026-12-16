/** The items whose name contains every word of the query, in any order, case ignored: "vcf 9" finds "vcf-9.0-full" */
export function filterByName<T>(items: T[], query: string, name: (item: T) => string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return items
  return items.filter((it) => {
    const n = name(it).toLowerCase()
    return words.every((w) => n.includes(w))
  })
}
