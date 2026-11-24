import { useInfiniteQuery } from "@tanstack/react-query";
import { locationService } from "@/services/location-service";
import { useAuthStore } from "@/stores/auth-store";

export function useEmployeeLocations(branchId?: number, enabled = true) {
  const userId = useAuthStore((s) => s.user?.id);
  return useInfiniteQuery({
    queryKey: ["locations", "active", userId, branchId],
    queryFn: ({ pageParam }) => locationService.list(branchId, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 30_000,
    enabled: userId !== undefined && enabled,
  });
}

export function useLocationHistory(
  userId: number | undefined,
  date: string,
  branchId?: number,
) {
  const viewerId = useAuthStore((s) => s.user?.id);
  return useInfiniteQuery({
    queryKey: ["locations", "history", viewerId, userId, date, branchId],
    queryFn: ({ pageParam }) =>
      locationService.history(userId!, date, branchId, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 30_000,
    enabled: viewerId !== undefined && userId !== undefined && Boolean(date),
  });
}
