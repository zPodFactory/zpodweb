import { statusHex, isInProgressStatus } from "@/lib/status-colors"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

interface StatusBadgeProps {
  status: string
  className?: string
}

/** A status as a solid pill in its tone, dark text on it */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase leading-4 text-[#1e1e2e]", className)}
      style={{ backgroundColor: statusHex(status) }}
    >
      {isInProgressStatus(status) && <Loader2 className="h-3 w-3 animate-spin" />}
      {status.replace(/_/g, " ")}
    </span>
  )
}
