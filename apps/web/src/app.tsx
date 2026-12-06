import { useEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  useLocation,
} from "react-router-dom";
import { PERMISSIONS, type PermissionSlug } from "@bengkel/shared";
import { refreshAccessToken } from "./lib/api";
import { useAuthStore } from "./stores/auth-store";
import { LoginPage } from "./pages/login-page";
import { AdminHomePage } from "./pages/admin-home-page";
import { KaryawanHomePage } from "./pages/karyawan-home-page";
import { WorkOrdersPage } from "./pages/work-orders-page";
import { WorkOrderDetailPage } from "./pages/work-order-detail-page";
import { ExpensesPage } from "./pages/expenses-page";
import { ClosingsPage } from "./pages/closings-page";
import { ClosingDetailPage } from "./pages/closing-detail-page";
import { ProfilePage } from "./pages/profile-page";
import { ChangePasswordPage } from "./pages/change-password-page";
import { ForgotPasswordPage } from "./pages/forgot-password-page";
import { SettingsPage } from "./pages/settings-page";
import { CmsPage } from "./pages/cms-page";
import { BranchesPage } from "./pages/branches-page";
import { ClientsPage } from "./pages/clients-page";
import { ClientDetailPage } from "./pages/client-detail-page";
import { BranchDetailPage } from "./pages/branch-detail-page";
import { UsersPage } from "./pages/users-page";
import { RolesPage } from "./pages/roles-page";
import { PermissionsPage } from "./pages/permissions-page";
import { AuditLogsPage } from "./pages/audit-logs-page";
import { AccessDenied } from "./components/layout/access-denied";
import { LocationTracker } from "./components/layout/location-tracker";
import { PageTransitionRoutes } from "./components/layout/page-transition-routes";
import { LocationsPage } from "./pages/locations-page";
import { useSyncSession } from "./hooks/use-sync-session";
import { useOnlineStatus } from "./hooks/use-online-status";
import { usePwaInstall } from "./hooks/use-pwa-install";
import { OfflineNotice } from "./components/layout/offline-notice";
import { PwaInstallGate } from "./components/layout/pwa-install-gate";
import { PageRefreshProvider } from "./components/layout/page-refresh";

function HomeDispatcher() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  if (hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT)) {
    return <AdminHomePage />;
  }
  return <KaryawanHomePage />;
}

function ProtectedRoute({
  children,
  anyOf,
}: {
  children: React.ReactNode;
  anyOf?: readonly PermissionSlug[];
}) {
  const user = useAuthStore((s) => s.user);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-sm text-muted-foreground">
        Memuat sesi...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (anyOf && !anyOf.some(hasPermission)) return <AccessDenied />;

  return <>{children}</>;
}

function FinanceRoute() {
  const tab = new URLSearchParams(useLocation().search).get("tab");
  const permissions =
    tab === "allocation"
      ? [PERMISSIONS.REPORT_VIEW_PROFIT]
      : tab === "receivables"
        ? [PERMISSIONS.EXP_VIEW_ALL]
        : tab === "expenses"
          ? [PERMISSIONS.EXP_VIEW_ALL, PERMISSIONS.EXP_CREATE]
          : [PERMISSIONS.EXP_VIEW_ALL, PERMISSIONS.REPORT_VIEW_PROFIT, PERMISSIONS.EXP_CREATE];
  return (
    <ProtectedRoute anyOf={permissions}>
      <ExpensesPage />
    </ProtectedRoute>
  );
}

export function App() {
  const pwa = usePwaInstall();
  const isLocalhost = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(
    window.location.hostname,
  );
  const canOpenApp =
    pwa.isStandalone || isLocalhost || import.meta.env.MODE === "development";
  useSyncSession();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const online = useOnlineStatus();
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (canOpenApp && !isInitialized && online) {
      refreshAccessToken();
    }
  }, [canOpenApp, isInitialized, online]);

  if (!canOpenApp) {
    return <PwaInstallGate pwa={pwa} />;
  }

  if (!online && !user)
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-5">
        <OfflineNotice />
      </main>
    );

  return (
    <BrowserRouter>
      {!online && (
        <div className="mx-auto w-full max-w-md px-5 pt-4">
          <OfflineNotice />
        </div>
      )}
      <LocationTracker />
      <PageRefreshProvider>
        <PageTransitionRoutes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <HomeDispatcher />
              </ProtectedRoute>
            }
          />
          <Route path="/expenses" element={<FinanceRoute />} />
          <Route
            path="/locations"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.LOCATION_VIEW]}>
                <LocationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/closings"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.REPORT_VIEW_PROFIT]}>
                <ClosingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/closings/:id"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.REPORT_VIEW_PROFIT]}>
                <ClosingDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/work-orders"
            element={
              <ProtectedRoute>
                <WorkOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/clients"
            element={
              <ProtectedRoute>
                <ClientsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/clients/:id"
            element={
              <ProtectedRoute>
                <ClientDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/work-orders/:id"
            element={
              <ProtectedRoute>
                <WorkOrderDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/cms"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <CmsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/branches"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <BranchesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/users"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <UsersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/branches/:id"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <BranchDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/roles"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <RolesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/permissions"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <PermissionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/audit-logs"
            element={
              <ProtectedRoute anyOf={[PERMISSIONS.CMS_MANAGE_ACCESS]}>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />
        </PageTransitionRoutes>
      </PageRefreshProvider>
    </BrowserRouter>
  );
}

export default App;
