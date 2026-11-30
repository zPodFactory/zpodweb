import { createBrowserRouter, Navigate } from "react-router"
import { RootLayout } from "@/components/layout/root-layout"
import { LoginPage } from "@/pages/login"
import { DashboardPage } from "@/pages/dashboard"
import { ZpodsPage } from "@/pages/zpods"
import { ComponentsPage } from "@/pages/components"
import { LibrariesPage } from "@/pages/libraries"
import { ProfilesPage } from "@/pages/profiles"
import { EndpointDetailPage, EndpointsPage } from "@/pages/endpoints"
import { ProfileMarketplacePage } from "@/pages/profile-marketplace"
import { FactoryPage } from "@/pages/factory"
import { MetricsPage } from "@/pages/metrics"
import { ZpodDetailPage } from "@/pages/zpod-detail"
import { SettingsPage } from "@/pages/settings"
import { GroupsPage, AccessRedirect } from "@/pages/groups"
import { AboutPage } from "@/pages/about"
import { AuthGuard, SuperadminOnly } from "@/components/auth-guard"

export const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/",
    element: (
      <AuthGuard>
        <RootLayout />
      </AuthGuard>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "zpods", element: <ZpodsPage /> },
      { path: "zpods/:id", element: <ZpodDetailPage /> },
      { path: "components", element: <ComponentsPage /> },
      { path: "libraries", element: <LibrariesPage /> },
      { path: "profiles", element: <ProfilesPage /> },
      { path: "profiles/marketplace", element: <ProfileMarketplacePage /> },
      { path: "endpoints", element: <EndpointsPage /> },
      { path: "endpoints/:id", element: <EndpointDetailPage /> },
      { path: "factory", element: <SuperadminOnly><FactoryPage /></SuperadminOnly> },
      { path: "metrics", element: <MetricsPage /> },
      { path: "users", element: <AccessRedirect tab="users" /> },
      { path: "access", element: <GroupsPage /> },
      { path: "groups", element: <AccessRedirect tab="groups" /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "about", element: <AboutPage /> },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/" replace />,
  },
])
