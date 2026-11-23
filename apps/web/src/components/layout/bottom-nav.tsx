import { useLocation, useNavigate } from "react-router-dom";
import { ClipboardList, Home, MapPin, User, Wallet } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { triggerHaptic } from "@/lib/haptics";
import { useAuthStore } from "@/stores/auth-store";

export function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);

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
        hasPermission(PERMISSIONS.EXP_VIEW_ALL) ||
        hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT),
    },
    {
      icon: MapPin,
      label: "Lokasi",
      path: "/locations",
      show: hasPermission(PERMISSIONS.LOCATION_VIEW),
    },
    { icon: User, label: "Profil", path: "/profile", show: true },
  ].filter((item) => item.show);

  return (
    <div className="vt-bottom-nav pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5">
      <nav
        aria-label="Navigasi utama"
        className="pointer-events-auto flex min-w-0 flex-1 items-center justify-around gap-1 rounded-full bg-foreground p-2 shadow-[0_12px_28px_rgba(22,21,15,0.22)]"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                if (active) {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                  return;
                }
                triggerHaptic("light");
                navigate(item.path);
              }}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.2,0,0,1)] active:scale-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-card/70 hover:text-card",
              )}
            >
              <Icon className="h-5 w-5" />
            </button>
          );
        })}
      </nav>
    </div>
  );
}
