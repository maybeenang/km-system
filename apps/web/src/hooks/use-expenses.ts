import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type {
  ExpenseDetail,
  ExpenseUpdateInput,
  FinanceFeedPage,
  PaginatedResponse,
} from "@bengkel/shared";
import { expenseService, type ExpenseItem } from "@/services/expense-service";
import { compressImage } from "@/lib/image";

export type ExpenseFilters = {
  branchId?: number;
  type?: "INCOME" | "EXPENSE";
  category?: string;
  q?: string;
  startDate?: string;
  endDate?: string;
};

export function useExpenseDetailQuery(id?: number, enabled = true) {
  return useQuery({
    queryKey: ["expenses", "detail", id],
    queryFn: () => expenseService.detail(id!),
    enabled: Boolean(id) && enabled,
  });
}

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
    onSuccess: async () => {
      // Invalidates both the list and the profit summary.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

function patchReceiptKey(
  queryClient: ReturnType<typeof useQueryClient>,
  expenseId: number,
  receiptKey: string | null,
) {
  queryClient.setQueryData<ExpenseDetail>(
    ["expenses", "detail", expenseId],
    (old) => (old ? { ...old, receiptKey } : old),
  );
  queryClient.setQueriesData<InfiniteData<FinanceFeedPage>>(
    { queryKey: ["expenses", "feed"] },
    (old) => {
      if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          data: page.data.map((item) =>
            item.source === "expense" && item.id === expenseId
              ? { ...item, receiptKey }
              : item,
          ),
        })),
      };
    },
  );
  queryClient.setQueriesData<InfiniteData<PaginatedResponse<ExpenseItem>>>(
    { queryKey: ["expenses", "list"] },
    (old) => {
      if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          data: page.data.map((item) =>
            item.id === expenseId ? { ...item, receiptKey } : item,
          ),
        })),
      };
    },
  );
}

export function useUploadExpenseReceiptMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, photo }: { id: number; photo: File }) =>
      expenseService.uploadReceipt(id, await compressImage(photo)),
    onSuccess: async (data, variables) => {
      patchReceiptKey(queryClient, variables.id, data.receiptKey);
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
      onSuccess?.();
    },
  });
}

export function useDeleteExpenseReceiptMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: expenseService.deleteReceipt,
    onSuccess: async (_res, expenseId) => {
      patchReceiptKey(queryClient, expenseId, null);
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
      onSuccess?.();
    },
  });
}

export function useUpdateExpenseMutation(
  onSuccess?: (updated: ExpenseDetail) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: ExpenseUpdateInput;
    }) => expenseService.update(id, payload),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["expenses", "detail", updated.id], updated);
      queryClient.setQueriesData<InfiniteData<FinanceFeedPage>>(
        { queryKey: ["expenses", "feed"] },
        (old) => {
          if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.map((item) =>
                item.source === "expense" && item.id === updated.id
                  ? {
                      ...item,
                      branchId: updated.branchId,
                      title: updated.title,
                      amount: updated.amount,
                      notes: updated.notes,
                      category: updated.category,
                      transactionDate: updated.transactionDate,
                      receiptKey: updated.receiptKey,
                    }
                  : item,
              ),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<ExpenseItem>>>(
        { queryKey: ["expenses", "list"] },
        (old) => {
          if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.map((item) =>
                item.id === updated.id
                  ? {
                      ...item,
                      branchId: updated.branchId,
                      title: updated.title,
                      amount: updated.amount,
                      notes: updated.notes,
                      category: updated.category,
                      transactionDate: updated.transactionDate,
                      receiptKey: updated.receiptKey,
                    }
                  : item,
              ),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.(updated);
    },
  });
}

export function useDeleteExpenseMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: expenseService.remove,
    onSuccess: async (_res, expenseId) => {
      queryClient.removeQueries({
        queryKey: ["expenses", "detail", expenseId],
      });
      queryClient.setQueriesData<InfiniteData<FinanceFeedPage>>(
        { queryKey: ["expenses", "feed"] },
        (old) => {
          if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter(
                (item) => !(item.source === "expense" && item.id === expenseId),
              ),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<ExpenseItem>>>(
        { queryKey: ["expenses", "list"] },
        (old) => {
          if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.id !== expenseId),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}
