import { useLocation, useNavigate } from "react-router-dom";
import {
  ClipboardList,
  Home,
  MapPin,
  Plus,
  User,
  Wallet,
} from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

type BottomNavProps = {
  onFabClick?: () => void;
};

export function BottomNav({ onFabClick }: BottomNavProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const user = useAuthStore((s) => s.user);

  const isAdmin =
    user?.roleName === "super-admin" || user?.roleName === "owner";

  const items = [
    { icon: Home, label: "Beranda", path: "/", show: true },
    {
      icon: ClipboardList,
      label: "Pekerjaan",
      path: "/work-orders",
      show: true,
    },
    {
      icon: Wallet,
      label: "Keuangan",
      path: "/expenses",
      show:
        isAdmin ||
        hasPermission(PERMISSIONS.EXP_VIEW_ALL) ||
        hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT),
    },
    {
      icon: MapPin,
      label: "Lokasi",
      path: "/locations",
      show: isAdmin || hasPermission(PERMISSIONS.BRANCH_VIEW_ALL),
    },
    { icon: User, label: "Profil", path: "/profile", show: true },
  ].filter((item) => item.show);

  return (
    <div className="fixed inset-x-0 bottom-5 z-40 mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 pointer-events-none">
      <nav
        aria-label="Navigasi utama"
        className="pointer-events-auto flex flex-1 items-center justify-between rounded-full bg-foreground p-1.5 shadow-lg"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-card/70 hover:text-card"
              )}
            >
              <Icon className="h-5 w-5" />
            </button>
          );
        })}
      </nav>

      {hasPermission(PERMISSIONS.WO_CREATE) && (
        <button
          type="button"
          onClick={onFabClick ?? (() => navigate("/work-orders"))}
          aria-label="Tambah"
          className="pointer-events-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-foreground bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95 cursor-pointer"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}
