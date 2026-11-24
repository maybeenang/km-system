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
  category?: string;
  q?: string;
  startDate?: string;
  endDate?: string;
};

export function useCurrentCashFlow(branchId?: number, enabled = true) {
  return useQuery({
    queryKey: ["expenses", "cash-flow", branchId],
    queryFn: () => expenseService.currentCashFlow(branchId),
    refetchInterval: 60_000,
    enabled,
  });
}

export function useFinanceFeedQuery(
  filters: ExpenseFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["expenses", "feed", filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      expenseService.feed({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

export function useExpensesInfiniteQuery(
  filters: ExpenseFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["expenses", "list", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      expenseService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

export function useProfitQuery(
  branchId?: number,
  enabled = true,
  range: { startDate?: string; endDate?: string } = {},
) {
  return useQuery({
    queryKey: ["expenses", "profit", branchId, range],
    queryFn: () => expenseService.getProfit(branchId, range),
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
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}
