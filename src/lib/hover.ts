/** How long the cursor rests on something before its hover card opens, everywhere in the app: long
 *  enough that sweeping the mouse across a page does not pop cards open on the way */
export const HOVER_CARD_DELAY = 700

/** The one hover card look, for chart tooltips and hover cards alike: Crust ground, Surface 1
 *  border, 10px radius, small text */
export const HOVER_CARD_CLASS =
  "z-[70] w-max max-w-[calc(100vw-1rem)] rounded-[10px] border border-[#45475a] bg-[#11111b] px-2.5 py-1.5 text-xs text-[#cdd6f4] shadow-lg shadow-black/40 outline-none"

/** Small time charts: the tooltip pinned above the plot's top-left corner, so it never hides the
 *  lines being read and stays put while the cursor moves (only its values change).
 *  Spread ABOVE_PLOT on <Tooltip>, put ABOVE_PLOT_CARD on its card */
export const ABOVE_PLOT = { position: { x: 0, y: 0 }, allowEscapeViewBox: { x: false, y: true }, wrapperStyle: { zIndex: 60 } }
export const ABOVE_PLOT_CARD = "-translate-y-full -mt-1.5"

/** Rows of figures in a chart tooltip: swatch, label, value as grid columns, label first like the
 *  hover cards, the values right-aligned in their own column so 9% and 105% line up.
 *  Each row is `contents`, its three cells take the columns; ROW_TOTAL cells add the rule above */
export const HINT_ROWS = "grid grid-cols-[auto_auto_minmax(7ch,auto)] items-center gap-x-2 gap-y-0.5"
export const HINT_VALUE = "text-right font-medium tabular-nums"
export const ROW_TOTAL = "mt-0.5 border-t border-[#313244] pt-0.5"
