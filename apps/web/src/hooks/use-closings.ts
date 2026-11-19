import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { closingService } from "@/services/closing-service";

export function useClosingIssues(branchId?: number) {
  return useInfiniteQuery({
    queryKey: ["closings", "issues", branchId],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      closingService.issues({ branchId, cursor: pageParam }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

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
