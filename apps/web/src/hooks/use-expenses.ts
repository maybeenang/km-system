import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { expenseService } from "@/services/expense-service";

export type ExpenseFilters = {
  branchId?: number;
  type?: "INCOME" | "EXPENSE";
};

export function useExpensesInfiniteQuery(filters: ExpenseFilters, limit = 20) {
  return useInfiniteQuery({
    queryKey: ["expenses", "list", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      expenseService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useProfitQuery(branchId?: number, enabled = true) {
  return useQuery({
    queryKey: ["expenses", "profit", branchId],
    queryFn: () => expenseService.getProfit(branchId),
    enabled,
  });
}

export function useCreateExpenseMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: expenseService.create,
    onSuccess: () => {
      // Invalidates both the list and the profit summary.
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      onSuccess?.();
    },
  });
}
