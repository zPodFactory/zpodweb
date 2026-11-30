import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { cn } from "@/lib/utils"

/** Catalog READMEs in the app's own typography. react-markdown never renders raw HTML, so a
 *  catalog cannot inject markup or script into the page. */
const COMPONENTS: Components = {
  h1: ({ children }) => <h3 className="text-base font-semibold text-foreground mt-2">{children}</h3>,
  h2: ({ children }) => <h3 className="text-base font-semibold text-foreground mt-2">{children}</h3>,
  h3: ({ children }) => <h4 className="text-sm font-semibold text-foreground mt-2">{children}</h4>,
  h4: ({ children }) => <h4 className="text-sm font-semibold text-foreground mt-2">{children}</h4>,
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#89b4fa] underline underline-offset-2 hover:text-[#b4befe]">
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[#89b4fa]/60 bg-[#89b4fa]/5 rounded-r px-3 py-2 text-muted-foreground [&>p]:m-0">
      {children}
    </blockquote>
  ),
  code: ({ className, children }) => (
    // Fenced blocks carry a language class and sit in <pre>; inline code does not
    <code className={cn(className ? "" : "rounded bg-muted px-1 py-0.5 text-[0.85em]", "font-mono")}>{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-md border bg-muted/50 p-3 text-xs leading-relaxed">{children}</pre>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border px-2 py-1 text-left font-semibold bg-muted/50">{children}</th>,
  td: ({ children }) => <td className="border px-2 py-1">{children}</td>,
  hr: () => <hr className="border-border" />,
}

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("space-y-3 text-sm text-foreground/90", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
