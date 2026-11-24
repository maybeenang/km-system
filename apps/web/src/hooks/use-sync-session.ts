import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { authService } from "@/services/auth-service";
import { useAuthStore } from "@/stores/auth-store";

export async function refreshCurrentSession(
  queryClient: QueryClient,
  isCurrent = () => true,
) {
  const initial = useAuthStore.getState();
  const token = initial.accessToken;
  if (!token) return;
  const user = await authService.getMe();
  const current = useAuthStore.getState();
  if (
    !isCurrent() ||
    current.accessToken !== token ||
    current.user?.id !== user.id ||
    current.user !== initial.user
  )
    return;
  const accessChanged =
    current.user.roleId !== user.roleId ||
    current.user.roleName !== user.roleName ||
    JSON.stringify([...current.user.permissions].sort()) !==
      JSON.stringify([...user.permissions].sort()) ||
    JSON.stringify([...current.user.branchIds].sort()) !==
      JSON.stringify([...user.branchIds].sort());
  if (accessChanged) queryClient.clear();
  if (JSON.stringify(current.user) !== JSON.stringify(user))
    current.setSession(token, user);
}

const SYNC_INTERVAL_MS = 300_000;
const VISIBILITY_COOLDOWN_MS = 60_000;

export function useSyncSession() {
  const userId = useAuthStore((state) => state.user?.id);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let pending = false;
    let lastSyncedAt = 0;
    const sync = async (force = false) => {
      if (stopped || pending || document.visibilityState !== "visible") return;
      if (!force && Date.now() - lastSyncedAt < VISIBILITY_COOLDOWN_MS) return;
      pending = true;
      lastSyncedAt = Date.now();
      try {
        await refreshCurrentSession(queryClient, () => !stopped);
      } catch {
        // Existing API handling covers expired sessions; transient failures keep the last UI state.
      } finally {
        pending = false;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void sync(false);
    };
    const timer = setInterval(() => void sync(true), SYNC_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    void sync(true);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId, queryClient]);
}
