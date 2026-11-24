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

export function useSyncSession() {
  const userId = useAuthStore((state) => state.user?.id);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let pending = false;
    const sync = async () => {
      if (stopped || pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        await refreshCurrentSession(queryClient, () => !stopped);
      } catch {
        // Existing API handling covers expired sessions; transient failures keep the last UI state.
      } finally {
        pending = false;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const timer = setInterval(sync, 60_000);
    document.addEventListener("visibilitychange", onVisibility);
    void sync();
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId, queryClient]);
}
