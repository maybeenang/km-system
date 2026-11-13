import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { attendanceService } from "@/services/attendance-service";
import { expenseService } from "@/services/expense-service";
import { workOrderService } from "@/services/work-order-service";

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

export function useWorkOrdersInfiniteQuery(
  filters: {
    branchId?: number;
    workStatus?: "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
    paymentStatus?: "NA" | "HUTANG" | "LUNAS";
    q?: string;
  },
  limit = 20
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useUpdateWorkOrderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof workOrderService.update>[1];
    }) => workOrderService.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "profit"] });
    },
  });
}
