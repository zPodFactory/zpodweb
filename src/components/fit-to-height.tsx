import { useLayoutEffect, useRef, useState, type ReactNode } from "react"

/**
 * Scales its content down (never up) so it fits between its own top and the bottom of the
 * window, and the width it is given: a tall diagram reads in one screen without scrolling.
 * Re-measured when the window or the content changes size. While `hold` is set (the user unfolded
 * part of it) the scale stays put and the content grows downward, the page scrolling instead.
 */
export function FitToHeight({ children, bottomGap = 40, minScale = 0.4, hold = false }: { children: ReactNode; bottomGap?: number; minScale?: number; hold?: boolean }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ scale: 1, height: 0 })
  const holdRef = useRef(hold)
  useLayoutEffect(() => {
    holdRef.current = hold
  }, [hold])

  useLayoutEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const measure = () => {
      const top = o.getBoundingClientRect().top + (o.closest("main")?.scrollTop ?? 0)
      const availH = window.innerHeight - top - bottomGap
      const availW = o.clientWidth
      const h = i.scrollHeight
      const w = i.scrollWidth
      if (!h || !w) return
      const fitted = Math.max(minScale, Math.min(1, availH / h, availW / w))
      setFit((f) => {
        const scale = holdRef.current ? Math.min(f.scale, availW / w) : fitted
        return Math.abs(f.scale - scale) < 0.005 && f.height === h * scale ? f : { scale, height: h * scale }
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(i)
    ro.observe(o)
    window.addEventListener("resize", measure)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [bottomGap, minScale])

  return (
    <div ref={outer} className="relative w-full overflow-hidden" style={{ height: fit.height || undefined }}>
      <div ref={inner} className="absolute left-1/2 top-0 w-max" style={{ transform: `translateX(-50%) scale(${fit.scale})`, transformOrigin: "top center" }}>
        {children}
      </div>
    </div>
  )
}
