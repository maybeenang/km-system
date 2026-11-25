import axios from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { attendanceService, type Attendance } from "@/services/attendance-service";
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
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: attendanceService.checkIn,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["attendance", "me"] });
    },
    onSuccess: (data) => {
      queryClient.setQueryData<Attendance | null>(
        ["attendance", "me", userId],
        data,
      );
      void queryClient.invalidateQueries({ queryKey: ["locations"] });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
      }
    },
  });
}

export function usePauseMutation() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: attendanceService.pause,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["attendance", "me"] });
    },
    onSuccess: (data) => {
      queryClient.setQueryData<Attendance | null>(
        ["attendance", "me", userId],
        data,
      );
      void queryClient.invalidateQueries({ queryKey: ["locations"] });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 400) {
        void queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
      }
    },
  });
}

export function useCheckOutMutation() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: attendanceService.checkOut,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["attendance", "me"] });
    },
    onSuccess: () => {
      queryClient.setQueryData<Attendance | null>(
        ["attendance", "me", userId],
        null,
      );
      void queryClient.invalidateQueries({ queryKey: ["locations"] });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 400) {
        void queryClient.invalidateQueries({ queryKey: ["attendance", "me"] });
      }
    },
  });
}
