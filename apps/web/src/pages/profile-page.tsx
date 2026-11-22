import { getInitials } from "@/lib/format";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  Lock,
  LogOut,
  Moon,
  SlidersHorizontal,
  Sun,
  UsersRound,
} from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { authService } from "@/services/auth-service";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { InfoRow } from "@/components/ui/info-row";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useQueryClient } from "@tanstack/react-query";

export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [logoutError, setLogoutError] = useState(false);

  const handleLogout = async () => {
    setLogoutError(false);
    try {
      await authService.logout();
      clearSession();
      queryClient.clear();
      navigate("/login", { replace: true });
    } catch {
      setLogoutError(true);
    }
  };

  if (!user) return null;

  const branchLabel = hasPermission(PERMISSIONS.BRANCH_VIEW_ALL)
    ? "Akses seluruh cabang"
    : user.branchIds.length > 0
      ? `Cabang ${user.branchIds.join(", ")}`
      : "Belum ada cabang";

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-10">
      <div className="mx-auto w-full max-w-md space-y-4">
        <PageHeader title="Profil" backTo="/" />
        {logoutError && (
          <Alert variant="destructive">
            <AlertDescription>
              Gagal keluar. Periksa koneksi dan coba lagi.
            </AlertDescription>
          </Alert>
        )}

        {/* Profile Card */}
        <SurfaceCard className="p-5 space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-foreground text-xl font-bold text-primary">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold text-foreground">
                {user.name}
              </h2>
              <p className="text-sm text-muted-foreground capitalize">
                {user.roleName}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Cabang</p>
            <span className="inline-block rounded-lg bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">
              {branchLabel}
            </span>
          </div>

          <div className="space-y-3 rounded-xl bg-muted/70 p-4">
            <InfoRow label="Username" value={user.username} />
            <InfoRow label="Nomor HP" value={user.phone ?? "-"} />
          </div>
        </SurfaceCard>

        {/* Kontrol Sistem (gated by cms-manage_access) */}
        {hasPermission(PERMISSIONS.CMS_MANAGE_ACCESS) && (
          <SurfaceCard
            role="button"
            tabIndex={0}
            onClick={() => navigate("/settings")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") navigate("/settings");
            }}
            className="flex items-center gap-3.5 p-4 cursor-pointer transition-colors hover:bg-muted/40"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">
                Kontrol sistem
              </p>
              <p className="text-xs text-muted-foreground">
                CMS, cabang, user, role, permission dan audit log
              </p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
          </SurfaceCard>
        )}

        {/* Settings Card */}
        <SurfaceCard className="divide-y divide-border/60">
          <SettingsMenuItem
            icon={UsersRound}
            title="Client dan riwayat"
            description="Cari client dan lihat riwayat pekerjaan"
            onClick={() => navigate("/clients")}
          />
          <button
            type="button"
            onClick={() => navigate("/change-password")}
            className="flex w-full items-center justify-between px-4 py-4 text-left cursor-pointer hover:bg-muted/30"
          >
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-muted-foreground" />
              <span className="text-sm font-semibold text-foreground">
                Ganti sandi
              </span>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </button>

          <div className="flex items-center justify-between px-4 py-3.5">
            <div className="flex items-center gap-3">
              <Sun className="h-5 w-5 text-foreground" />
              <span className="text-sm font-semibold text-foreground">
                Tema
              </span>
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  theme === "light"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Terang</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  theme === "dark"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Gelap</span>
              </button>
            </div>
          </div>
        </SurfaceCard>

        {/* Logout */}
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleLogout}
          className="w-full"
        >
          <LogOut className="h-5 w-5" />
          <span>Keluar</span>
        </Button>

        <p className="pt-2 text-center text-xs text-muted-foreground">
          KM-System versi 1.0
        </p>
      </div>
    </div>
  );
}
