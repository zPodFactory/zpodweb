import { Link } from "react-router"
import { Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/status-badge"
import { StatHint } from "@/components/stats/stat-hint"
import type { Endpoint } from "@/types"

type Named = Pick<Endpoint, "id" | "name">

function EndpointLinks({ endpoints }: { endpoints: Named[] }) {
  return (
    <>
      {endpoints.map((ep, i) => (
        <span key={ep.id}>
          {i > 0 && ", "}
          <Link to={`/endpoints/${ep.id}`} className="text-[#89b4fa] underline-offset-2 hover:underline">
            {ep.name}
          </Link>
        </span>
      ))}
    </>
  )
}

function MaintenanceCard({ endpoints }: { endpoints: Named[] }) {
  const many = endpoints.length > 1
  return (
    <div className="max-w-[22rem] space-y-1.5 leading-relaxed">
      <div className="flex items-center gap-1.5 font-medium text-[#f9e2af]">
        <span className="h-2 w-2 shrink-0 rounded-full bg-[#f9e2af]" />
        {many ? "Endpoints in maintenance" : "Endpoint in maintenance"}
      </div>
      <p className="text-muted-foreground">
        No new zPod, destroy, component, disk, global routing or enet change can start on <EndpointLinks endpoints={endpoints} />,
        for anyone, superadmins included. Runs already started finish, and local networks, storage and NFS keep working.
      </p>
      <p className="text-muted-foreground">It ends when an administrator turns maintenance off on the endpoint's page.</p>
    </div>
  )
}

/** A button an endpoint in maintenance blocks: dimmed yellow, a lock, and why on hover */
export function MaintenanceButton({ endpoints, label }: { endpoints: Named[]; label: string }) {
  return (
    <StatHint hint={<MaintenanceCard endpoints={endpoints} />} className="inline-flex cursor-not-allowed">
      <Button
        size="sm"
        disabled
        aria-label={`${label}: endpoint in maintenance`}
        className="gap-1.5 border border-[#f9e2af]/30 bg-[#f9e2af]/10 text-[#f9e2af]/70 disabled:opacity-100"
      >
        <Lock className="h-3 w-3" />
        {label}
      </Button>
    </StatHint>
  )
}

/** An endpoint's status badge; MAINTENANCE explains itself on hover */
export function EndpointStatusBadge({ ep }: { ep: Named & { status: string } }) {
  if (ep.status !== "MAINTENANCE") return <StatusBadge status={ep.status} />
  return (
    <StatHint hint={<MaintenanceCard endpoints={[ep]} />}>
      <StatusBadge status={ep.status} />
    </StatHint>
  )
}
