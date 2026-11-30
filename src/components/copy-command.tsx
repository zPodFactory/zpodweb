import { useState } from "react"
import { Check, Copy } from "lucide-react"
import { toast } from "sonner"
import { copyToClipboard, cn } from "@/lib/utils"

/**
 * A shell command on one line with a copy button; a check mark confirms the copy. `copyText`
 * copies something else than shown, `what` names it in the toast (a masked token shown, the full one copied); `fill` takes the
 * whole width and truncates instead of growing.
 */
export function CopyCommand({ command, copyText, what = "Command", fill = false, className }: { command: string; copyText?: string; what?: string; fill?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (await copyToClipboard(copyText ?? command)) {
      setCopied(true)
      // the check confirms at the button, the toast says what went to the clipboard, as elsewhere
      toast.success(`${what} copied`)
      setTimeout(() => setCopied(false), 1500)
    } else toast.error("Could not copy")
  }
  return (
    <span className={cn("flex items-center gap-2 rounded bg-[#1e1e2e] py-1 pl-2 pr-1", className)}>
      <code className={cn("whitespace-nowrap font-mono text-[11px] text-[#cdd6f4]", fill && "min-w-0 flex-1 truncate")}>{command}</code>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy command"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#89b4fa] hover:bg-[#313244]"
      >
        {copied ? <Check className="h-3 w-3 text-[#a6e3a1]" /> : <Copy className="h-3 w-3" />}
      </button>
    </span>
  )
}
