import { useEffect } from "react"
import { Outlet } from "react-router"
import { Sidebar } from "./sidebar"
import { Header } from "./header"
import { MobileNav } from "./mobile-nav"
import { HintLayer } from "@/components/hint-layer"
import { CommandSearch } from "@/components/command-search"
import { useTargetStore } from "@/stores/target-store"
import { usePreferencesStore } from "@/stores/preferences-store"

export function RootLayout() {
  const { targets, activeTargetId } = useTargetStore()
  const activeTarget = targets.find((t) => t.id === activeTargetId)
  // A page formats its dates as it renders: changing how they read redraws it
  const timeKey = usePreferencesStore((s) => `${s.timeStyle}-${s.timeZone}`)

  useEffect(() => {
    document.title = activeTarget ? activeTarget.name : "zPodFactory"
  }, [activeTarget])

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar className="hidden lg:flex" />
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        <Header />
        <main className="flex-1 overflow-auto p-4 md:p-6 scrollbar-hide min-w-0">
          <div key={timeKey} className="contents">
            <Outlet />
          </div>
        </main>
      </div>
      <MobileNav />
      <HintLayer />
      <CommandSearch />
    </div>
  )
}
