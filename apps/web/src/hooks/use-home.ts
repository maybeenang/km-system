import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { attendanceService } from "@/services/attendance-service";
import { useAuthStore } from "@/stores/auth-store";

export function useAttendanceMeQuery() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ["attendance", "me", userId],
    queryFn: attendanceService.getMe,
    enabled: userId !== undefined,
  });
}

export function useCheckInMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: attendanceService.checkIn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
    },
  });
}

export function usePauseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: attendanceService.pause,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
    },
  });
}

export function useCheckOutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: attendanceService.checkOut,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
    },
  });
}
