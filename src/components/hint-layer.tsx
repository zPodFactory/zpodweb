import { useEffect, useRef, useState } from "react"
import { HOVER_CARD_CLASS } from "@/lib/hover"

/** How long the pointer rests on an element before its hint shows */
const DELAY = 300

/**
 * The hover card for plain text hints, app-wide: any element with data-hint="…" shows that text
 * in the shared card style, following the pointer and flipping near the window's right and bottom
 * edges. It replaces the browser's native title tooltips (unthemed, slow, can't be styled).
 * Richer cards (rows, swatches) use StatHint.
 */
export function HintLayer() {
  const [hint, setHint] = useState<{ text: string; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    let target: Element | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let x = 0
    let y = 0
    const hide = () => {
      clearTimeout(timer)
      target = null
      setHint(null)
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return
      const el = (e.target as Element | null)?.closest?.("[data-hint]") ?? null
      if (el === target) return
      clearTimeout(timer)
      target = el
      setHint(null)
      const text = el?.getAttribute("data-hint")
      if (!el || !text) return
      timer = setTimeout(() => setHint({ text, x, y }), DELAY)
    }
    const move = (e: PointerEvent) => {
      x = e.clientX
      y = e.clientY
      setHint((h) => (h ? { ...h, x, y } : h))
    }
    document.addEventListener("pointerover", over)
    document.addEventListener("pointermove", move, { passive: true })
    document.addEventListener("pointerdown", hide)
    window.addEventListener("scroll", hide, true)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("pointerover", over)
      document.removeEventListener("pointermove", move)
      document.removeEventListener("pointerdown", hide)
      window.removeEventListener("scroll", hide, true)
    }
  }, [])

  useEffect(() => {
    if (hint && box.current) {
      const r = box.current.getBoundingClientRect()
      if (r.width !== size.w || r.height !== size.h) setSize({ w: r.width, h: r.height })
    }
  }, [hint, size])

  if (!hint) return null
  const gap = 14
  const left = hint.x + gap + size.w > window.innerWidth - 8 ? hint.x - gap - size.w : hint.x + gap
  const top = hint.y + gap + size.h > window.innerHeight - 8 ? hint.y - gap - size.h : hint.y + gap
  return (
    <div ref={box} role="tooltip" className={`pointer-events-none fixed whitespace-pre-line ${HOVER_CARD_CLASS}`} style={{ left: Math.max(4, left), top: Math.max(4, top), zIndex: 60 }}>
      {hint.text}
    </div>
  )
}
