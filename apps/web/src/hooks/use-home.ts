import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { attendanceService } from "@/services/attendance-service";
import { expenseService } from "@/services/expense-service";

export function useAttendanceMeQuery() {
  return useQuery({
    queryKey: ["attendance", "me"],
    queryFn: attendanceService.getMe,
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

export function useProfitQuery(branchId?: number) {
  return useQuery({
    queryKey: ["expenses", "profit", branchId],
    queryFn: () => expenseService.getProfit(branchId),
  });
}
