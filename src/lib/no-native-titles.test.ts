import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/** Every hover in the app uses the one card style (StatHint, data-hint, chart tooltips): no native
 *  title tooltip on a DOM element or a component that passes it down to one. Props named title on
 *  other components (HintCard, dialogs, panels) are theirs. */
const DOM_LIKE = /^(?:[a-z][a-z0-9]*|Badge|Link|Button|TableCell|TableHead|TableRow)$/

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : []
  })
}

describe("hover rule", () => {
  it("leaves no native title tooltip", () => {
    const offenders: string[] = []
    for (const f of files(join(__dirname, ".."))) {
      const s = readFileSync(f, "utf8")
      for (const m of s.matchAll(/\stitle=[{"]/g)) {
        const open = s.lastIndexOf("<", m.index)
        const tag = /^<([A-Za-z.]+)/.exec(s.slice(open))?.[1] ?? ""
        if (DOM_LIKE.test(tag)) offenders.push(`${f.split("/src/")[1]}:${s.slice(0, m.index).split("\n").length} <${tag}>`)
      }
    }
    expect(offenders).toEqual([])
  })
})
