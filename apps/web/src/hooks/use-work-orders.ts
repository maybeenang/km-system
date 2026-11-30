import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type {
  FinanceFeedPage,
  PaginatedResponse,
  ReceivablesPage,
} from "@bengkel/shared";
import {
  workOrderService,
  type WorkOrderCreatePayload,
  type WorkOrderItem,
} from "@/services/work-order-service";
import type { ExpenseItem } from "@/services/expense-service";

export type WorkOrderFilters = {
  branchId?: number;
  clientId?: number;
  workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  receivable?: boolean;
  assignedTo?: number;
  startDate?: string;
  endDate?: string;
  q?: string;
};

export function useWorkOrderQuery(id: number | undefined) {
  return useQuery({
    queryKey: ["work-orders", "detail", id],
    queryFn: () => workOrderService.detail(id as number),
    enabled: id !== undefined,
    retry: false,
  });
}

export function useMyCompletedWorkOrdersSummary(
  userId?: number,
  branchId?: number,
) {
  return useQuery({
    queryKey: ["work-orders", "summary", "me", userId, branchId],
    queryFn: () => workOrderService.myCompletedSummary(branchId),
    enabled: userId !== undefined && branchId !== undefined,
  });
}

export function useDashboardWorkSummary(branchId?: number) {
  return useQuery({
    queryKey: ["work-orders", "summary", "dashboard", branchId],
    queryFn: () => workOrderService.dashboardSummary(branchId),
    refetchInterval: 60_000,
  });
}

export function useReceivablesSummary(branchId?: number, enabled = true) {
  return useQuery({
    queryKey: ["work-orders", "receivables-summary", branchId],
    queryFn: () => workOrderService.receivablesSummary(branchId),
    enabled,
  });
}

export type ReceivablesFilters = {
  branchId?: number;
  startDate?: string;
  endDate?: string;
  paymentStatus?: "NA" | "HUTANG";
  clientId?: number;
  q?: string;
};

export function useReceivablesInfiniteQuery(
  filters: ReceivablesFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", "receivables", filters, limit],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.receivables({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

export function useBulkPaymentMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkPayment,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useBulkMarkReceivablesHutangMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkMarkReceivablesHutang,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useBulkDeleteReceivablesMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkDeleteReceivables,
    onSuccess: async (_res, payload) => {
      const deletedSet = new Set(payload.ids);
      for (const deletedId of deletedSet) {
        queryClient.removeQueries({
          queryKey: ["work-orders", "detail", deletedId],
        });
        queryClient.removeQueries({
          queryKey: ["work-order-photos", deletedId],
        });
      }
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<WorkOrderItem>>>(
        {
          queryKey: ["work-orders"],
          predicate: (query) =>
            !query.queryKey.includes("receivables") &&
            !query.queryKey.includes("detail") &&
            !query.queryKey.includes("summary") &&
            !query.queryKey.includes("receivables-summary"),
        },
        (old) => {
          if (!isInfinitePages<WorkOrderItem>(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => !deletedSet.has(item.id)),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<ReceivablesPage>>(
        { queryKey: ["work-orders", "receivables"] },
        (old) => {
          if (!isInfinitePages(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data
                .map((group) => ({
                  ...group,
                  workOrders: group.workOrders.filter(
                    (wo) => !deletedSet.has(wo.id),
                  ),
                }))
                .filter((group) => group.workOrders.length > 0),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<FinanceFeedPage>>(
        { queryKey: ["expenses", "feed"] },
        (old) => {
          if (!isInfinitePages(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter(
                (item) =>
                  item.workOrderId === null || !deletedSet.has(item.workOrderId),
              ),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<ExpenseItem>>>(
        { queryKey: ["expenses", "list"] },
        (old) => {
          if (!isInfinitePages<ExpenseItem>(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter(
                (item) =>
                  item.workOrderId === null || !deletedSet.has(item.workOrderId),
              ),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    },
  });
}

export function useBulkSettleMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkSettle,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    },
  });
}

export function useWorkOrdersInfiniteQuery(
  filters: WorkOrderFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

export function useCreateWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      files,
    }: {
      payload: WorkOrderCreatePayload;
      files?: { before?: File; after?: File };
    }) => workOrderService.create(payload, files),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

function isInfinitePages<T>(
  value: unknown,
): value is InfiniteData<{ data: T[] }> {
  return Boolean(
    value &&
      typeof value === "object" &&
      "pages" in value &&
      Array.isArray((value as InfiniteData<unknown>).pages),
  );
}

export function useUpdateWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof workOrderService.update>[1];
    }) => workOrderService.update(id, payload),
    onSuccess: async (updatedWo, variables) => {
      queryClient.setQueryData<WorkOrderItem>(
        ["work-orders", "detail", variables.id],
        (old) => (old ? { ...old, ...updatedWo } : old),
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<WorkOrderItem>>>(
        {
          queryKey: ["work-orders"],
          predicate: (query) =>
            !query.queryKey.includes("receivables") &&
            !query.queryKey.includes("detail") &&
            !query.queryKey.includes("summary") &&
            !query.queryKey.includes("receivables-summary"),
        },
        (old) => {
          if (!isInfinitePages<WorkOrderItem>(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.map((item) =>
                item.id === variables.id ? { ...item, ...updatedWo } : item,
              ),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({
          queryKey: ["work-order-photos", variables.id],
        }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeleteWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.remove,
    onSuccess: async (_res, deletedId) => {
      queryClient.removeQueries({
        queryKey: ["work-orders", "detail", deletedId],
      });
      queryClient.removeQueries({
        queryKey: ["work-order-photos", deletedId],
      });
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<WorkOrderItem>>>(
        {
          queryKey: ["work-orders"],
          predicate: (query) =>
            !query.queryKey.includes("receivables") &&
            !query.queryKey.includes("detail") &&
            !query.queryKey.includes("summary") &&
            !query.queryKey.includes("receivables-summary"),
        },
        (old) => {
          if (!isInfinitePages<WorkOrderItem>(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.id !== deletedId),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<ReceivablesPage>>(
        { queryKey: ["work-orders", "receivables"] },
        (old) => {
          if (!isInfinitePages(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data
                .map((group) => ({
                  ...group,
                  workOrders: group.workOrders.filter(
                    (wo) => wo.id !== deletedId,
                  ),
                }))
                .filter((group) => group.workOrders.length > 0),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<FinanceFeedPage>>(
        { queryKey: ["expenses", "feed"] },
        (old) => {
          if (!isInfinitePages(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.workOrderId !== deletedId),
            })),
          };
        },
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<ExpenseItem>>>(
        { queryKey: ["expenses", "list"] },
        (old) => {
          if (!isInfinitePages<ExpenseItem>(old)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.workOrderId !== deletedId),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useAcceptWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.accept,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useRejectWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      workOrderService.reject(id, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useReassignWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, assignedTo }: { id: number; assignedTo: number }) =>
      workOrderService.reassign(id, { assignedTo }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useSettleWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.settle,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["closings"] }),
        queryClient.invalidateQueries({ queryKey: ["allocation", "report"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useUploadWorkOrderPhotoMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      type,
      file,
    }: {
      id: number;
      type: "BEFORE" | "AFTER";
      file: File;
    }) => workOrderService.uploadPhoto(id, type, file),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["work-order-photos"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeleteWorkOrderPhotoMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      workOrderId,
      photoId,
    }: {
      workOrderId: number;
      photoId: number;
    }) => workOrderService.deletePhoto(workOrderId, photoId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["work-order-photos"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useWorkOrderPhotosQuery(
  id: number | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: ["work-order-photos", id],
    queryFn: () => workOrderService.photos(id as number),
    enabled: enabled && id !== undefined,
  });
}
