import type { InputHTMLAttributes } from "react"
import { cn } from "@/lib/utils"

/** A native checkbox in the theme: dark box, Surface 2 border, accent fill with a check when on */
export function Checkbox({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <input
      type="checkbox"
      className={cn(
        "peer h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border border-[#585b70] bg-[#181825] transition-colors",
        "zp-check checked:border-[#a6e3a1] checked:bg-[#a6e3a1]",
        "hover:border-[#7f849c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
      {...props}
    />
  )
}
