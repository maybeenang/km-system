import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  closingService,
  type ClosingPreview,
} from "@/services/closing-service";

export function useClosingDetail(id?: number) {
  return useQuery({
    queryKey: ["closings", "detail", id],
    enabled: id !== undefined,
    queryFn: () => closingService.detail(id!),
    retry: false,
  });
}

export function useClosingTransactions(id?: number) {
  return useInfiniteQuery({
    queryKey: ["closings", "transactions", id],
    enabled: id !== undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => closingService.transactions(id!, pageParam),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useClosings(branchId?: number, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["closings", branchId],
    enabled,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      closingService.list({ branchId, cursor: pageParam }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
export function useClosingPreview(branchId?: number, period?: string) {
  return useQuery({
    queryKey: ["closings", "preview", branchId, period],
    enabled: Boolean(branchId && period),
    queryFn: () => closingService.preview(branchId!, period!),
  });
}
export function useClosePeriod(onSuccess: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      branchId,
      period,
      expected,
    }: {
      branchId: number;
      period: string;
      expected: Pick<
        ClosingPreview,
        "totalJobs" | "totalIncome" | "totalExpense"
      >;
    }) => closingService.close(branchId, period, expected),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["closings"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess();
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["closings", "preview"] });
    },
  });
}
