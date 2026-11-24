import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { refreshCurrentSession } from "@/hooks/use-sync-session";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PULL_THRESHOLD = 70;
const EXCLUDED_TARGETS =
  "[role='dialog'], [data-slot='bottom-sheet-body'], .leaflet-container, form, input, textarea, select, [contenteditable='true']";

type RefreshContextValue = {
  refresh: () => Promise<void>;
  refreshing: boolean;
  online: boolean;
  failed: boolean;
};
const RefreshContext = createContext<RefreshContextValue | null>(null);

/** Refreshes server data without reloading the document or discarding form state. */
export function PageRefreshProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const gesture = useRef<{ x: number; y: number; distance: number } | null>(
    null,
  );

  const refresh = useCallback(async () => {
    if (!navigator.onLine || pending.current) return;
    pending.current = true;
    setRefreshing(true);
    setFailed(false);
    try {
      await refreshCurrentSession(client);
      await client.invalidateQueries(
        { refetchType: "active" },
        { throwOnError: true },
      );
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    const start = (event: TouchEvent) => {
      if (
        !navigator.onLine ||
        pending.current ||
        event.touches.length !== 1 ||
        window.scrollY > 0 ||
        !(event.target instanceof Element) ||
        event.target.closest(EXCLUDED_TARGETS) ||
        document.querySelector("[role='dialog'][aria-modal='true']")
      )
        return;
      // Nested scroll regions and horizontal controls keep their own gestures.
      for (
        let element: Element | null = event.target;
        element && element !== document.body;
        element = element.parentElement
      ) {
        const style = window.getComputedStyle(element);
        if (
          /(auto|scroll)/.test(style.overflowY) &&
          element.scrollHeight > element.clientHeight
        )
          return;
      }
      const touch = event.touches[0];
      gesture.current = { x: touch.clientX, y: touch.clientY, distance: 0 };
    };
    const move = (event: TouchEvent) => {
      const current = gesture.current;
      if (!current) return;
      if (event.touches.length !== 1 || window.scrollY > 0) {
        gesture.current = null;
        setPullDistance(0);
        return;
      }
      const touch = event.touches[0];
      const dy = touch.clientY - current.y;
      const dx = touch.clientX - current.x;
      if (dy <= 0 || Math.abs(dx) > dy) {
        gesture.current = null;
        setPullDistance(0);
        return;
      }
      if (dy < 12) return;
      if (event.cancelable) event.preventDefault();
      current.distance = dy;
      setPullDistance(Math.min(dy, PULL_THRESHOLD));
    };
    const end = (event: TouchEvent) => {
      const shouldRefresh =
        event.type === "touchend" &&
        (gesture.current?.distance ?? 0) >= PULL_THRESHOLD;
      gesture.current = null;
      setPullDistance(0);
      if (shouldRefresh) void refresh();
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, [refresh]);

  const status = refreshing
    ? "Memperbarui data..."
    : pullDistance >= PULL_THRESHOLD
      ? "Lepaskan untuk memperbarui"
      : pullDistance > 0
        ? "Tarik untuk memperbarui"
        : failed
          ? "Gagal memperbarui data"
          : !online
            ? "Tidak ada koneksi"
            : "";

  return (
    <RefreshContext.Provider value={{ refresh, refreshing, online, failed }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto w-fit rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-card shadow-lg",
          !status && "sr-only",
        )}
      >
        {status}
      </div>
    </RefreshContext.Provider>
  );
}

export function PageRefreshButton({ className }: { className?: string }) {
  const context = useContext(RefreshContext);
  if (!context) return null;
  const { refresh, refreshing, online, failed } = context;
  const label = !online
    ? "Tidak ada koneksi"
    : failed
      ? "Gagal memperbarui data, coba lagi"
      : refreshing
        ? "Memperbarui data"
        : "Perbarui data halaman";
  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      className={className}
      aria-label={label}
      title={label}
      disabled={!online || refreshing}
      onClick={() => void refresh()}
    >
      <RefreshCw className={cn(refreshing && "animate-spin")} />
    </Button>
  );
}
