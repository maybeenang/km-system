import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import { refreshAccessToken } from "./lib/api";
import { useAuthStore } from "./stores/auth-store";
import { LoginPage } from "./pages/login-page";
import { AdminHomePage } from "./pages/admin-home-page";
import { KaryawanHomePage } from "./pages/karyawan-home-page";
import { WorkOrdersPage } from "./pages/work-orders-page";
import { WorkOrderDetailPage } from "./pages/work-order-detail-page";
import { ExpensesPage } from "./pages/expenses-page";
import { ClosingDetailPage } from "./pages/closing-detail-page";
import { ProfilePage } from "./pages/profile-page";
import { SettingsPage } from "./pages/settings-page";
import { CmsPage } from "./pages/cms-page";
import { BranchesPage } from "./pages/branches-page";
import { UsersPage } from "./pages/users-page";
import { RolesPage } from "./pages/roles-page";
import { PermissionsPage } from "./pages/permissions-page";
import { AuditLogsPage } from "./pages/audit-logs-page";

function HomeDispatcher() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  if (hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT)) {
    return <AdminHomePage />;
  }
  return <KaryawanHomePage />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isInitialized = useAuthStore((s) => s.isInitialized);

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

  return <>{children}</>;
}

export function App() {
  const isInitialized = useAuthStore((s) => s.isInitialized);

  useEffect(() => {
    if (!isInitialized) {
      refreshAccessToken();
    }
  }, [isInitialized]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <HomeDispatcher />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute>
              <ExpensesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/closings/:id"
          element={
            <ProtectedRoute>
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
          path="/settings"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/cms"
          element={
            <ProtectedRoute>
              <CmsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/branches"
          element={
            <ProtectedRoute>
              <BranchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/users"
          element={
            <ProtectedRoute>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/roles"
          element={
            <ProtectedRoute>
              <RolesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/permissions"
          element={
            <ProtectedRoute>
              <PermissionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/audit-logs"
          element={
            <ProtectedRoute>
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
